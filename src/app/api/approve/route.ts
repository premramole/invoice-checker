import { NextResponse } from "next/server";
import {
  DuplicateInvoiceError,
  insertApprovedInvoice,
  isDatabaseConfigured,
} from "@/lib/db";
import { evaluateInvoice, normalizeInvoice } from "@/lib/evaluate";

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error:
          "Cannot approve yet: DATABASE_URL is not configured on the server.",
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const payload = body as {
    invoice?: Record<string, unknown>;
    fileName?: unknown;
  };

  if (!payload?.invoice || typeof payload.invoice !== "object") {
    return NextResponse.json(
      { error: "Request must include an invoice object." },
      { status: 400 },
    );
  }

  const invoice = normalizeInvoice(payload.invoice);
  const fileName =
    typeof payload.fileName === "string" && payload.fileName.trim()
      ? payload.fileName.trim()
      : null;

  // Always re-run checks on the server before approving (never trust the browser).
  const check = await evaluateInvoice(invoice);
  if (check.status !== "ready") {
    return NextResponse.json(
      {
        error: "Invoice cannot be approved until all review issues are fixed.",
        check,
      },
      { status: 409 },
    );
  }

  try {
    const saved = await insertApprovedInvoice(invoice, fileName);
    return NextResponse.json(
      { id: saved.id, approvedAt: saved.approvedAt, invoice },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof DuplicateInvoiceError) {
      return NextResponse.json(
        {
          error: err.message,
        },
        { status: 409 },
      );
    }

    const pgCode = (err as { code?: string })?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        {
          error:
            "This invoice has already been approved (duplicate vendor and invoice number).",
        },
        { status: 409 },
      );
    }

    const message = err instanceof Error ? err.message : "Database error";
    console.error("Approve invoice error:", message);
    return NextResponse.json(
      { error: "Could not save the approved invoice. Please try again." },
      { status: 500 },
    );
  }
}
