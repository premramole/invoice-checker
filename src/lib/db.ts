import { Pool } from "pg";
import type { DuplicateMatch, ExtractedInvoice } from "@/lib/types";

const globalForPg = globalThis as unknown as {
  invoiceCheckerPool?: Pool;
  invoiceCheckerSchemaReady?: Promise<void>;
};

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!globalForPg.invoiceCheckerPool) {
    let isLocal = false;
    try {
      const hostname = new URL(connectionString).hostname;
      isLocal = hostname === "localhost" || hostname === "127.0.0.1";
    } catch {
      isLocal = false;
    }

    globalForPg.invoiceCheckerPool = new Pool({
      connectionString,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 5,
    });
  }

  return globalForPg.invoiceCheckerPool;
}

export async function ensureSchema(): Promise<void> {
  if (!globalForPg.invoiceCheckerSchemaReady) {
    const pool = getPool();
    globalForPg.invoiceCheckerSchemaReady = pool
      .query(`
        CREATE TABLE IF NOT EXISTS invoices (
          id SERIAL PRIMARY KEY,
          vendor TEXT NOT NULL,
          invoice_number TEXT NOT NULL,
          invoice_date TEXT,
          due_date TEXT,
          currency TEXT,
          line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
          subtotal NUMERIC(12, 2),
          tax NUMERIC(12, 2),
          total NUMERIC(12, 2),
          file_name TEXT,
          approved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE UNIQUE INDEX IF NOT EXISTS invoices_vendor_number_unique
          ON invoices (LOWER(TRIM(vendor)), LOWER(TRIM(invoice_number)));
      `)
      .then(() => undefined)
      .catch((error) => {
        globalForPg.invoiceCheckerSchemaReady = undefined;
        throw error;
      });
  }

  await globalForPg.invoiceCheckerSchemaReady;
}

export async function findDuplicateInvoice(
  vendor: string,
  invoiceNumber: string,
): Promise<DuplicateMatch | null> {
  await ensureSchema();
  const pool = getPool();

  const result = await pool.query<{
    id: number;
    vendor: string;
    invoice_number: string;
    approved_at: Date;
    total: string | null;
    currency: string | null;
  }>(
    `
      SELECT id, vendor, invoice_number, approved_at, total, currency
      FROM invoices
      WHERE LOWER(TRIM(vendor)) = LOWER(TRIM($1))
        AND LOWER(TRIM(invoice_number)) = LOWER(TRIM($2))
      LIMIT 1
    `,
    [vendor, invoiceNumber],
  );

  const row = result.rows[0];
  if (!row) return null;

  return {
    id: row.id,
    vendor: row.vendor,
    invoiceNumber: row.invoice_number,
    approvedAt: row.approved_at.toISOString(),
    total: row.total !== null ? Number(row.total) : null,
    currency: row.currency,
  };
}

export async function insertApprovedInvoice(
  invoice: ExtractedInvoice,
  fileName: string | null,
): Promise<{ id: number; approvedAt: string }> {
  await ensureSchema();
  const pool = getPool();

  const result = await pool.query<{ id: number; approved_at: Date }>(
    `
      INSERT INTO invoices (
        vendor,
        invoice_number,
        invoice_date,
        due_date,
        currency,
        line_items,
        subtotal,
        tax,
        total,
        file_name
      )
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10)
      RETURNING id, approved_at
    `,
    [
      invoice.vendor?.trim() ?? "",
      invoice.invoiceNumber?.trim() ?? "",
      invoice.invoiceDate?.trim() ?? null,
      invoice.dueDate?.trim() ?? null,
      invoice.currency?.trim() ?? null,
      JSON.stringify(invoice.lineItems),
      invoice.subtotal,
      invoice.tax,
      invoice.total,
      fileName,
    ],
  );

  const row = result.rows[0];
  return {
    id: row.id,
    approvedAt: row.approved_at.toISOString(),
  };
}
