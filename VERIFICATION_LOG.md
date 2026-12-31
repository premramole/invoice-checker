# Verification Log

The 7 test invoice files below were **generated with Claude** (they are synthetic test files, not real council invoices).

Run each file through the live app (`https://invoice-checker-delta.vercel.app/`) or locally (`http://localhost:3000`) and fill in **Actual result**, **What the tool got wrong**, and **How I checked it**.

| File | What was tested | Expected | Actual result | What the tool got wrong | How I checked it |
| --- | --- | --- | --- | --- | --- |
| `01_clean.pdf` | Clean, valid invoice with all required fields, matching math, and valid dates | **Ready to approve** (can be approved and saved to Postgres) |  |  |  |
| `02_duplicate_of_01.pdf` | Duplicate of `01_clean.pdf` uploaded after `01_clean.pdf` is approved | **Needs review** — flagged as `duplicate_invoice` (same vendor and invoice number) |  |  |  |
| `03_wrong_total.pdf` | Invoice whose line items / subtotal + tax do not match the printed total | **Needs review** — flagged as `totals_mismatch` |  |  |  |
| `04_missing_number.pdf` | Invoice with a missing invoice number | **Needs review** — flagged as `missing_field` (invoice number is missing) |  |  |  |
| `05_future_date.pdf` | Invoice with an invoice date in the future | **Needs review** — flagged as `future_date` |  |  |  |
| `06_blurry_tilted_scan.jpg` | Messy, blurry, tilted scanned image invoice | Fields extracted accurately where readable (or left `null` if unreadable, never guessed); clerk can inspect side-by-side and fix any misread field before re-checking |  |  |  |
| `07_two_pages.pdf` | Two-page PDF invoice | Line items and totals extracted across both pages; math checks run across all extracted items |  |  |  |
