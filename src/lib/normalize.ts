/**
 * Normalize a vendor name for duplicate matching:
 * - lowercase
 * - ignore punctuation
 * - ignore whole words "ltd" and "limited"
 * - ignore all spaces
 */
export function normalizeVendor(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(limited|ltd)\b/g, " ")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Normalize an invoice number for duplicate matching:
 * - lowercase
 * - ignore spaces and dashes
 */
export function normalizeInvoiceNumber(value: string): string {
  return value.toLowerCase().replace(/[\s-]+/g, "");
}
