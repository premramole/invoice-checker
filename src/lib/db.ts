import { Pool, type PoolClient } from "pg";
import { normalizeInvoiceNumber, normalizeVendor } from "@/lib/normalize";
import type { DuplicateMatch, ExtractedInvoice } from "@/lib/types";

const globalForPg = globalThis as unknown as {
  invoiceCheckerPool?: Pool;
  invoiceCheckerSchemaReady?: Promise<void>;
};

// Matches normalizeVendor() in src/lib/normalize.ts so existing rows are matched too.
const NORMALIZED_VENDOR_SQL = `
  REGEXP_REPLACE(
    REGEXP_REPLACE(
      REGEXP_REPLACE(LOWER(vendor), '[^a-z0-9[:space:]]', ' ', 'g'),
      '\\m(limited|ltd)\\M', ' ', 'g'
    ),
    '[^a-z0-9]', '', 'g'
  )
`;

// Matches normalizeInvoiceNumber() in src/lib/normalize.ts (ignores case, spaces, dashes).
const NORMALIZED_INVOICE_NUMBER_SQL = `
  REGEXP_REPLACE(LOWER(invoice_number), '[[:space:]-]+', '', 'g')
`;

export class DuplicateInvoiceError extends Error {
  readonly duplicate: DuplicateMatch;

  constructor(duplicate: DuplicateMatch) {
    super(
      `Duplicate invoice: ${duplicate.vendor} #${duplicate.invoiceNumber} was already approved.`,
    );
    this.name = "DuplicateInvoiceError";
    this.duplicate = duplicate;
  }
}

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

async function queryDuplicate(
  client: Pool | PoolClient,
  vendor: string,
  invoiceNumber: string,
): Promise<DuplicateMatch | null> {
  const vendorKey = normalizeVendor(vendor);
  const numberKey = normalizeInvoiceNumber(invoiceNumber);
  if (!vendorKey || !numberKey) return null;

  const result = await client.query<{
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
      WHERE ${NORMALIZED_VENDOR_SQL} = $1
        AND ${NORMALIZED_INVOICE_NUMBER_SQL} = $2
      LIMIT 1
    `,
    [vendorKey, numberKey],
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

export async function findDuplicateInvoice(
  vendor: string,
  invoiceNumber: string,
): Promise<DuplicateMatch | null> {
  await ensureSchema();
  return queryDuplicate(getPool(), vendor, invoiceNumber);
}

export async function insertApprovedInvoice(
  invoice: ExtractedInvoice,
  fileName: string | null,
): Promise<{ id: number; approvedAt: string }> {
  await ensureSchema();
  const pool = getPool();
  const client = await pool.connect();

  const vendor = invoice.vendor?.trim() ?? "";
  const invoiceNumber = invoice.invoiceNumber?.trim() ?? "";
  const lockKey = `${normalizeVendor(vendor)}|${normalizeInvoiceNumber(invoiceNumber)}`;

  try {
    await client.query("BEGIN");
    // Serialize concurrent approvals for the same normalized vendor + invoice number.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [lockKey]);

    const duplicate = await queryDuplicate(client, vendor, invoiceNumber);
    if (duplicate) {
      await client.query("ROLLBACK");
      throw new DuplicateInvoiceError(duplicate);
    }

    const result = await client.query<{ id: number; approved_at: Date }>(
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
        vendor,
        invoiceNumber,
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

    await client.query("COMMIT");

    const row = result.rows[0];
    return {
      id: row.id,
      approvedAt: row.approved_at.toISOString(),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
