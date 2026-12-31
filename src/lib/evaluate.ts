import { buildCheckResult, runInvoiceChecks } from "@/lib/checks";
import { findDuplicateInvoice, isDatabaseConfigured } from "@/lib/db";
import type { CheckResult, ExtractedInvoice } from "@/lib/types";

export function toNumberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

export function toStringOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeInvoice(
  raw: Record<string, unknown>,
): ExtractedInvoice {
  const rawItems = Array.isArray(raw.lineItems) ? raw.lineItems : [];

  return {
    vendor: toStringOrNull(raw.vendor),
    invoiceNumber: toStringOrNull(raw.invoiceNumber),
    invoiceDate: toStringOrNull(raw.invoiceDate),
    dueDate: toStringOrNull(raw.dueDate),
    currency: toStringOrNull(raw.currency),
    lineItems: rawItems.map((item) => {
      const obj = (item ?? {}) as Record<string, unknown>;
      return {
        description: toStringOrNull(obj.description) ?? "",
        quantity: toNumberOrNull(obj.quantity),
        unitPrice: toNumberOrNull(obj.unitPrice),
        amount: toNumberOrNull(obj.amount),
      };
    }),
    subtotal: toNumberOrNull(raw.subtotal),
    tax: toNumberOrNull(raw.tax),
    total: toNumberOrNull(raw.total),
  };
}

/**
 * Runs deterministic checks AND checks Postgres for duplicates.
 * Shared by /api/extract, /api/check, and /api/approve.
 */
export async function evaluateInvoice(
  invoice: ExtractedInvoice,
): Promise<CheckResult> {
  const issues = runInvoiceChecks(invoice);

  if (!isDatabaseConfigured()) {
    issues.push({
      code: "database_not_configured",
      message:
        "Duplicate check could not run because DATABASE_URL is not set on the server.",
    });
    return buildCheckResult(issues);
  }

  if (invoice.vendor?.trim() && invoice.invoiceNumber?.trim()) {
    try {
      const duplicate = await findDuplicateInvoice(
        invoice.vendor,
        invoice.invoiceNumber,
      );
      if (duplicate) {
        const approvedDate = duplicate.approvedAt.slice(0, 10);
        issues.push({
          code: "duplicate_invoice",
          message: `Duplicate invoice: ${duplicate.vendor} #${duplicate.invoiceNumber} was already approved on ${approvedDate}.`,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Database error";
      console.error("Duplicate check failed:", message);
      issues.push({
        code: "database_error",
        message:
          "Duplicate check could not run because the database could not be reached.",
      });
    }
  }

  return buildCheckResult(issues);
}
