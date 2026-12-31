"use client";

import { useState } from "react";
import type { CheckResult, ExtractedInvoice, LineItem } from "@/lib/types";

interface InvoiceReviewProps {
  fileName: string;
  isPdf: boolean;
  previewUrl: string;
  initialInvoice: ExtractedInvoice;
  initialCheck: CheckResult;
  onStartOver: () => void;
}

interface ApprovedRecord {
  id: number;
  approvedAt: string;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function InvoiceReview({
  fileName,
  isPdf,
  previewUrl,
  initialInvoice,
  initialCheck,
  onStartOver,
}: InvoiceReviewProps) {
  const [invoice, setInvoice] = useState<ExtractedInvoice>(initialInvoice);
  const [check, setCheck] = useState<CheckResult>(initialCheck);
  const [isDirty, setIsDirty] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [approved, setApproved] = useState<ApprovedRecord | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function updateField<K extends keyof ExtractedInvoice>(
    field: K,
    value: ExtractedInvoice[K],
  ) {
    setInvoice((prev) => ({ ...prev, [field]: value }));
    setIsDirty(true);
    setActionError(null);
  }

  function updateLineItem(index: number, patch: Partial<LineItem>) {
    setInvoice((prev) => ({
      ...prev,
      lineItems: prev.lineItems.map((item, idx) =>
        idx === index ? { ...item, ...patch } : item,
      ),
    }));
    setIsDirty(true);
    setActionError(null);
  }

  function addLineItem() {
    setInvoice((prev) => ({
      ...prev,
      lineItems: [
        ...prev.lineItems,
        { description: "", quantity: 1, unitPrice: null, amount: null },
      ],
    }));
    setIsDirty(true);
    setActionError(null);
  }

  function removeLineItem(index: number) {
    setInvoice((prev) => ({
      ...prev,
      lineItems: prev.lineItems.filter((_, idx) => idx !== index),
    }));
    setIsDirty(true);
    setActionError(null);
  }

  async function handleRecheck() {
    setIsChecking(true);
    setActionError(null);

    try {
      const response = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice }),
      });
      const data = (await response.json()) as {
        invoice?: ExtractedInvoice;
        check?: CheckResult;
        error?: string;
      };

      if (!response.ok || !data.check || !data.invoice) {
        setActionError(data.error ?? "Could not re-check the invoice.");
        return;
      }

      setInvoice(data.invoice);
      setCheck(data.check);
      setIsDirty(false);
    } catch {
      setActionError("Network error while re-checking the invoice.");
    } finally {
      setIsChecking(false);
    }
  }

  async function handleApprove() {
    setIsApproving(true);
    setActionError(null);

    try {
      const response = await fetch("/api/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice, fileName }),
      });
      const data = (await response.json()) as {
        id?: number;
        approvedAt?: string;
        check?: CheckResult;
        error?: string;
      };

      if (data.check) {
        setCheck(data.check);
        setIsDirty(false);
      }

      if (!response.ok || !data.id || !data.approvedAt) {
        setActionError(data.error ?? "Could not approve this invoice.");
        return;
      }

      setApproved({ id: data.id, approvedAt: data.approvedAt });
    } catch {
      setActionError("Network error while approving the invoice.");
    } finally {
      setIsApproving(false);
    }
  }

  const canApprove =
    !approved && !isDirty && !isChecking && !isApproving && check.status === "ready";

  const inputClass =
    "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500";

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
      {/* Left: Original uploaded invoice */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-6">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <p className="truncate text-sm font-medium text-slate-900">
            {fileName}
          </p>
          <button
            type="button"
            onClick={onStartOver}
            className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            New invoice
          </button>
        </div>
        <div className="bg-slate-100 p-3">
          {isPdf ? (
            <iframe
              src={previewUrl}
              title={`Preview of ${fileName}`}
              className="h-[72vh] min-h-[480px] w-full rounded-lg border border-slate-200 bg-white"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- local blob preview URL
            <img
              src={previewUrl}
              alt={`Preview of ${fileName}`}
              className="mx-auto max-h-[72vh] rounded-lg border border-slate-200 bg-white object-contain"
            />
          )}
        </div>
      </section>

      {/* Right: Verdict + editable fields + approve */}
      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {approved ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
            <h2 className="text-base font-semibold text-emerald-900">
              Invoice approved
            </h2>
            <p className="mt-1 text-sm text-emerald-800">
              Saved to the database as record #{approved.id} on{" "}
              {new Date(approved.approvedAt).toLocaleString()}.
            </p>
            <button
              type="button"
              onClick={onStartOver}
              className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Check another invoice
            </button>
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Review &amp; verify
              </h2>
              <span
                className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                  isDirty
                    ? "bg-slate-200 text-slate-700"
                    : check.status === "ready"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                }`}
              >
                {isDirty ? "Edited — re-check required" : check.label}
              </span>
            </div>

            {!isDirty && check.issues.length > 0 ? (
              <ul className="mt-3 space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
                {check.issues.map((issue, idx) => (
                  <li key={`${issue.code}-${idx}`} className="flex gap-2">
                    <span aria-hidden="true" className="font-semibold">
                      •
                    </span>
                    <span>{issue.message}</span>
                  </li>
                ))}
              </ul>
            ) : !isDirty ? (
              <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
                All required fields, math totals, dates, and duplicate checks
                passed.
              </p>
            ) : (
              <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-700">
                You edited one or more fields. Click <strong>Re-check</strong>{" "}
                to verify totals, dates, and duplicates before approving.
              </p>
            )}
          </div>
        )}

        {/* Main invoice fields */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">
            Vendor
            <input
              type="text"
              value={invoice.vendor ?? ""}
              disabled={Boolean(approved)}
              onChange={(e) => updateField("vendor", e.target.value || null)}
              className={inputClass}
            />
          </label>
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">
            Invoice Number
            <input
              type="text"
              value={invoice.invoiceNumber ?? ""}
              disabled={Boolean(approved)}
              onChange={(e) =>
                updateField("invoiceNumber", e.target.value || null)
              }
              className={`${inputClass} font-mono`}
            />
          </label>
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">
            Invoice Date (YYYY-MM-DD)
            <input
              type="text"
              placeholder="YYYY-MM-DD"
              value={invoice.invoiceDate ?? ""}
              disabled={Boolean(approved)}
              onChange={(e) =>
                updateField("invoiceDate", e.target.value || null)
              }
              className={`${inputClass} font-mono`}
            />
          </label>
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">
            Due Date (YYYY-MM-DD)
            <input
              type="text"
              placeholder="YYYY-MM-DD"
              value={invoice.dueDate ?? ""}
              disabled={Boolean(approved)}
              onChange={(e) => updateField("dueDate", e.target.value || null)}
              className={`${inputClass} font-mono`}
            />
          </label>
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">
            Currency
            <input
              type="text"
              placeholder="GBP, USD, INR"
              value={invoice.currency ?? ""}
              disabled={Boolean(approved)}
              onChange={(e) => updateField("currency", e.target.value || null)}
              className={`${inputClass} font-mono uppercase`}
            />
          </label>
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">
            Subtotal
            <input
              type="number"
              step="0.01"
              value={invoice.subtotal ?? ""}
              disabled={Boolean(approved)}
              onChange={(e) =>
                updateField("subtotal", parseOptionalNumber(e.target.value))
              }
              className={`${inputClass} font-mono`}
            />
          </label>
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">
            Tax
            <input
              type="number"
              step="0.01"
              value={invoice.tax ?? ""}
              disabled={Boolean(approved)}
              onChange={(e) =>
                updateField("tax", parseOptionalNumber(e.target.value))
              }
              className={`${inputClass} font-mono`}
            />
          </label>
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-500">
            Total
            <input
              type="number"
              step="0.01"
              value={invoice.total ?? ""}
              disabled={Boolean(approved)}
              onChange={(e) =>
                updateField("total", parseOptionalNumber(e.target.value))
              }
              className={`${inputClass} font-mono font-semibold`}
            />
          </label>
        </div>

        {/* Editable line items */}
        <div>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Line Items
            </h3>
            {!approved ? (
              <button
                type="button"
                onClick={addLineItem}
                className="text-xs font-medium text-blue-700 hover:text-blue-800"
              >
                + Add line item
              </button>
            ) : null}
          </div>

          {invoice.lineItems.length === 0 ? (
            <p className="mt-2 rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
              No line items extracted.
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {invoice.lineItems.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 items-end gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                >
                  <label className="col-span-12 text-[11px] font-medium text-slate-500 sm:col-span-5">
                    Description
                    <input
                      type="text"
                      value={item.description}
                      disabled={Boolean(approved)}
                      onChange={(e) =>
                        updateLineItem(idx, { description: e.target.value })
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                    />
                  </label>
                  <label className="col-span-4 text-[11px] font-medium text-slate-500 sm:col-span-2">
                    Qty
                    <input
                      type="number"
                      step="any"
                      value={item.quantity ?? ""}
                      disabled={Boolean(approved)}
                      onChange={(e) =>
                        updateLineItem(idx, {
                          quantity: parseOptionalNumber(e.target.value),
                        })
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm text-slate-900 disabled:bg-slate-100"
                    />
                  </label>
                  <label className="col-span-4 text-[11px] font-medium text-slate-500 sm:col-span-2">
                    Unit
                    <input
                      type="number"
                      step="0.01"
                      value={item.unitPrice ?? ""}
                      disabled={Boolean(approved)}
                      onChange={(e) =>
                        updateLineItem(idx, {
                          unitPrice: parseOptionalNumber(e.target.value),
                        })
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm text-slate-900 disabled:bg-slate-100"
                    />
                  </label>
                  <label className="col-span-4 text-[11px] font-medium text-slate-500 sm:col-span-2">
                    Amount
                    <input
                      type="number"
                      step="0.01"
                      value={item.amount ?? ""}
                      disabled={Boolean(approved)}
                      onChange={(e) =>
                        updateLineItem(idx, {
                          amount: parseOptionalNumber(e.target.value),
                        })
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm text-slate-900 disabled:bg-slate-100"
                    />
                  </label>
                  {!approved ? (
                    <div className="col-span-12 flex justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() => removeLineItem(idx)}
                        aria-label={`Remove line item ${idx + 1}`}
                        className="rounded px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                      >
                        ✕
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        {actionError ? (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {actionError}
          </p>
        ) : null}

        {!approved ? (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={handleRecheck}
              disabled={isChecking || isApproving}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isChecking ? "Checking..." : "Re-check"}
            </button>
            <button
              type="button"
              onClick={handleApprove}
              disabled={!canApprove}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              {isApproving ? "Approving..." : "Approve invoice"}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
