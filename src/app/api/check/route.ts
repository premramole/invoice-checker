import { NextResponse } from "next/server";
import { evaluateInvoice, normalizeInvoice } from "@/lib/evaluate";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const rawInvoice = (body as { invoice?: Record<string, unknown> })?.invoice;
  if (!rawInvoice || typeof rawInvoice !== "object") {
    return NextResponse.json(
      { error: "Request must include an invoice object." },
      { status: 400 },
    );
  }

  const invoice = normalizeInvoice(rawInvoice);
  const check = await evaluateInvoice(invoice);

  return NextResponse.json({ invoice, check });
}
