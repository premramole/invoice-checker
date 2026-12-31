# Verification Log

The 7 test invoice files below were **generated with Claude** (they are synthetic test files, not real council invoices).

| Test | What was tested | Actual result | What the tool got wrong | How I checked it |
| --- | --- | --- | --- | --- |
| 01_clean.pdf | Valid invoice | Ready to approve on first upload | Nothing seen | Compared fields with the PDF |
| 02_duplicate_of_01.pdf | Same invoice again | Flagged as duplicate; Approve disabled | Nothing seen | Uploaded after approving 01 |
| 03_wrong_total.pdf | Wrong printed total | Flagged: 1000.00 + 200.00 = 1200.00, total is 1500.00 | Nothing seen | Read the warning |
| 04_missing_number.pdf | No invoice number | Flagged: invoice number is missing | Nothing seen | Read the warning |
| 05_future_date.pdf | Future date | Flagged: 2027-03-15 is in the future | Nothing seen | Read the warning |
| 06_blurry_tilted_scan.jpg | Tilted, slightly blurry scan | Ready to approve on first upload; duplicate on re-upload | Nothing seen | Compared values with the expected ones |
| 07_two_pages.pdf | Two-page invoice | Passed on first upload; duplicate on re-upload | Nothing seen | Read the verdict |
| Edit 01: Ltd to Limited, Re-check | Vendor name variation | Ready to approve | Missed the duplicate | Edited the field in the live app; did not approve |
| Edit 01: BW-1042 to BW1042, Re-check | Number format variation | Ready to approve | Missed the duplicate | Edited the field in the live app; did not approve |

**Update after fix:** Normalized duplicate matching was added in `src/lib/normalize.ts` and `src/lib/db.ts` (ignoring case, spaces, punctuation, and whole words `Ltd`/`Limited` in vendor names, and ignoring case, spaces, and dashes in invoice numbers, for both check and approve). Read-only retests against the existing approved Neon rows passed for all 7 test cases, including `Brightway Office Supplies Limited` + `BW-1042` (matched row `#1`) and `Brightway Office Supplies Ltd` + `BW1042` (matched row `#1`), without approving anything new.
