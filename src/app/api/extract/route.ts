import { GoogleGenAI, Type } from "@google/genai";
import { NextResponse } from "next/server";
import { evaluateInvoice, normalizeInvoice } from "@/lib/evaluate";

const ACCEPTED_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const EXTRACTION_PROMPT = `
You are an invoice data extractor for a local council finance clerk.
Extract ONLY the information actually printed on this invoice.
- Return null for any field that is missing, blank, or unreadable. Do NOT guess or calculate missing numbers.
- Format dates as YYYY-MM-DD when clearly readable; otherwise return the raw date string or null.
- Return currency as a 3-letter ISO code (like GBP, USD, EUR, INR) if shown; otherwise null.
- Extract every line item shown on the invoice.
- Parse all money amounts as plain numbers (no currency symbols or commas).
`.trim();

const INVOICE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    vendor: { type: Type.STRING, nullable: true },
    invoiceNumber: { type: Type.STRING, nullable: true },
    invoiceDate: { type: Type.STRING, nullable: true },
    dueDate: { type: Type.STRING, nullable: true },
    currency: { type: Type.STRING, nullable: true },
    lineItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          quantity: { type: Type.NUMBER, nullable: true },
          unitPrice: { type: Type.NUMBER, nullable: true },
          amount: { type: Type.NUMBER, nullable: true },
        },
        required: ["description"],
      },
    },
    subtotal: { type: Type.NUMBER, nullable: true },
    tax: { type: Type.NUMBER, nullable: true },
    total: { type: Type.NUMBER, nullable: true },
  },
  required: [
    "vendor",
    "invoiceNumber",
    "invoiceDate",
    "dueDate",
    "currency",
    "lineItems",
    "subtotal",
    "tax",
    "total",
  ],
};

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Server is missing GEMINI_API_KEY." },
      { status: 500 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected a multipart/form-data upload." },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "No invoice file was uploaded." },
      { status: 400 },
    );
  }

  if (!ACCEPTED_TYPES.has(file.type)) {
    return NextResponse.json(
      { error: "Unsupported file type. Upload a PDF, PNG, JPG, or WebP." },
      { status: 400 },
    );
  }

  if (file.size === 0 || file.size > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json(
      { error: "File must be non-empty and under 10 MB." },
      { status: 400 },
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const base64Data = buffer.toString("base64");

    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          inlineData: {
            mimeType: file.type,
            data: base64Data,
          },
        },
        EXTRACTION_PROMPT,
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: INVOICE_SCHEMA,
        temperature: 0,
      },
    });

    const text = response.text;
    if (!text) {
      return NextResponse.json(
        { error: "AI returned an empty response. Please try again." },
        { status: 502 },
      );
    }

    const parsed = JSON.parse(text) as Record<string, unknown>;
    const invoice = normalizeInvoice(parsed);
    const check = await evaluateInvoice(invoice);

    return NextResponse.json({ invoice, check });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to extract invoice data.";
    console.error("Invoice extraction error:", message);

    const isBusy =
      message.includes("503") ||
      message.includes("UNAVAILABLE") ||
      message.includes("429") ||
      message.includes("RESOURCE_EXHAUSTED");

    return NextResponse.json(
      {
        error: isBusy
          ? "The AI model is temporarily busy. Please click Extract fields again in a moment."
          : "Could not extract data from this invoice. Please try again.",
      },
      { status: 502 },
    );
  }
}
