export interface LineItem {
  description: string;
  quantity: number | null;
  unitPrice: number | null;
  amount: number | null;
}

export interface ExtractedInvoice {
  vendor: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  currency: string | null;
  lineItems: LineItem[];
  subtotal: number | null;
  tax: number | null;
  total: number | null;
}

export interface CheckIssue {
  code:
    | "missing_field"
    | "totals_mismatch"
    | "negative_amount"
    | "invalid_date"
    | "future_date"
    | "old_date"
    | "due_before_invoice"
    | "duplicate_invoice"
    | "database_not_configured"
    | "database_error";
  message: string;
}

export type CheckStatus = "ready" | "needs_review";

export interface CheckResult {
  status: CheckStatus;
  label: "Ready to approve" | "Needs review";
  issues: CheckIssue[];
}

export interface DuplicateMatch {
  id: number;
  vendor: string;
  invoiceNumber: string;
  approvedAt: string;
  total: number | null;
  currency: string | null;
}
