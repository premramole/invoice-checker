import type { CheckIssue, CheckResult, ExtractedInvoice } from "@/lib/types";

const MONEY_TOLERANCE = 0.01;
const MAX_AGE_DAYS = 365;
const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function moneyDiffers(a: number, b: number): boolean {
  return Math.abs(round2(a) - round2(b)) > MONEY_TOLERANCE;
}

function parseStrictIsoDate(value: string): Date | null {
  const match = DATE_REGEX.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

function getTodayUtc(referenceDate: Date): Date {
  return new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate(),
    ),
  );
}

/**
 * Pure, deterministic invoice rules (no AI, no database).
 * Pass `today` in tests for reproducible date checks.
 */
export function runInvoiceChecks(
  invoice: ExtractedInvoice,
  today: Date = new Date(),
): CheckIssue[] {
  const issues: CheckIssue[] = [];

  // 1. Missing required fields
  if (!invoice.vendor?.trim()) {
    issues.push({
      code: "missing_field",
      message: "Vendor name is missing.",
    });
  }
  if (!invoice.invoiceNumber?.trim()) {
    issues.push({
      code: "missing_field",
      message: "Invoice number is missing.",
    });
  }
  if (!invoice.invoiceDate?.trim()) {
    issues.push({
      code: "missing_field",
      message: "Invoice date is missing.",
    });
  }
  if (invoice.total === null || !Number.isFinite(invoice.total)) {
    issues.push({
      code: "missing_field",
      message: "Total amount is missing.",
    });
  }

  // 2. Negative amounts
  if (invoice.subtotal !== null && invoice.subtotal < 0) {
    issues.push({
      code: "negative_amount",
      message: `Subtotal is negative (${invoice.subtotal.toFixed(2)}).`,
    });
  }
  if (invoice.tax !== null && invoice.tax < 0) {
    issues.push({
      code: "negative_amount",
      message: `Tax is negative (${invoice.tax.toFixed(2)}).`,
    });
  }
  if (invoice.total !== null && invoice.total < 0) {
    issues.push({
      code: "negative_amount",
      message: `Total is negative (${invoice.total.toFixed(2)}).`,
    });
  }

  // 3. Line item and total math checks
  invoice.lineItems.forEach((item, index) => {
    const label = item.description.trim() || `Line item ${index + 1}`;
    if (
      item.quantity !== null &&
      item.unitPrice !== null &&
      item.amount !== null
    ) {
      const expected = round2(item.quantity * item.unitPrice);
      if (moneyDiffers(expected, item.amount)) {
        issues.push({
          code: "totals_mismatch",
          message: `"${label}": qty (${item.quantity}) × unit price (${item.unitPrice.toFixed(2)}) = ${expected.toFixed(2)}, but amount is ${item.amount.toFixed(2)}.`,
        });
      }
    }
  });

  const allLineAmountsPresent =
    invoice.lineItems.length > 0 &&
    invoice.lineItems.every((item) => item.amount !== null);

  if (allLineAmountsPresent) {
    const itemsSum = round2(
      invoice.lineItems.reduce((sum, item) => sum + (item.amount ?? 0), 0),
    );

    if (invoice.subtotal !== null && moneyDiffers(itemsSum, invoice.subtotal)) {
      issues.push({
        code: "totals_mismatch",
        message: `Line items sum to ${itemsSum.toFixed(2)}, but subtotal is ${invoice.subtotal.toFixed(2)}.`,
      });
    } else if (
      invoice.subtotal === null &&
      invoice.tax !== null &&
      invoice.total !== null &&
      moneyDiffers(itemsSum + invoice.tax, invoice.total)
    ) {
      issues.push({
        code: "totals_mismatch",
        message: `Line items (${itemsSum.toFixed(2)}) + tax (${invoice.tax.toFixed(2)}) = ${(itemsSum + invoice.tax).toFixed(2)}, but total is ${invoice.total.toFixed(2)}.`,
      });
    }
  }

  if (invoice.subtotal !== null && invoice.total !== null) {
    if (invoice.tax !== null) {
      const expectedTotal = round2(invoice.subtotal + invoice.tax);
      if (moneyDiffers(expectedTotal, invoice.total)) {
        issues.push({
          code: "totals_mismatch",
          message: `Subtotal (${invoice.subtotal.toFixed(2)}) + tax (${invoice.tax.toFixed(2)}) = ${expectedTotal.toFixed(2)}, but total is ${invoice.total.toFixed(2)}.`,
        });
      }
    } else if (moneyDiffers(invoice.subtotal, invoice.total)) {
      issues.push({
        code: "totals_mismatch",
        message: `Subtotal (${invoice.subtotal.toFixed(2)}) does not match total (${invoice.total.toFixed(2)}) and tax is missing.`,
      });
    }
  }

  // 4. Date checks
  const todayUtc = getTodayUtc(today);
  let parsedInvoiceDate: Date | null = null;

  if (invoice.invoiceDate?.trim()) {
    parsedInvoiceDate = parseStrictIsoDate(invoice.invoiceDate);
    if (!parsedInvoiceDate) {
      issues.push({
        code: "invalid_date",
        message: `Invoice date "${invoice.invoiceDate}" is not a valid YYYY-MM-DD date.`,
      });
    } else {
      const diffMs = todayUtc.getTime() - parsedInvoiceDate.getTime();
      const diffDays = diffMs / (1000 * 60 * 60 * 24);

      if (diffDays < 0) {
        issues.push({
          code: "future_date",
          message: `Invoice date (${invoice.invoiceDate}) is in the future.`,
        });
      } else if (diffDays > MAX_AGE_DAYS) {
        issues.push({
          code: "old_date",
          message: `Invoice date (${invoice.invoiceDate}) is more than 1 year old.`,
        });
      }
    }
  }

  if (invoice.dueDate?.trim()) {
    const parsedDueDate = parseStrictIsoDate(invoice.dueDate);
    if (!parsedDueDate) {
      issues.push({
        code: "invalid_date",
        message: `Due date "${invoice.dueDate}" is not a valid YYYY-MM-DD date.`,
      });
    } else if (
      parsedInvoiceDate &&
      parsedDueDate.getTime() < parsedInvoiceDate.getTime()
    ) {
      issues.push({
        code: "due_before_invoice",
        message: `Due date (${invoice.dueDate}) is before invoice date (${invoice.invoiceDate}).`,
      });
    }
  }

  return issues;
}

export function buildCheckResult(issues: CheckIssue[]): CheckResult {
  if (issues.length === 0) {
    return {
      status: "ready",
      label: "Ready to approve",
      issues: [],
    };
  }

  return {
    status: "needs_review",
    label: "Needs review",
    issues,
  };
}
