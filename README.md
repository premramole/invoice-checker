# The Invoice That Almost Got Paid: Prem Ramole

## The problem, in my words

A council finance clerk has to check supplier invoices (PDFs or photos/scans) before approving them for payment. Doing that by hand is slow and easy to get wrong: a clerk can miss a blank invoice number, overlook a line item or total that does not add up, approve an invoice with a strange date, or pay the same invoice twice.

This tool gives the clerk a single screen to upload an invoice, let AI read the printed fields, let **plain deterministic code** decide whether it is **Ready to approve** or **Needs review** (with specific reasons), review and edit the fields side by side with the original file, re-check after any edit, and save approved invoices to a persistent Postgres database so duplicates are caught later.

The AI only extracts what is printed on the page. It does **not** make the approval decision.

## Questions I asked (and the answers), and questions I'd still ask

No questions were sent to or answered by the city council during this challenge.

The full list of questions I would ask the city council — along with what I assumed for each — is in [QUESTIONS_AND_ASSUMPTIONS.md](./QUESTIONS_AND_ASSUMPTIONS.md).

## Assumptions I made

These are summarized from [QUESTIONS_AND_ASSUMPTIONS.md](./QUESTIONS_AND_ASSUMPTIONS.md):

- **Required fields:** `vendor`, `invoiceNumber`, `invoiceDate`, and `total` must be present. `dueDate`, `currency`, `subtotal`, `tax`, and line items are optional unless needed to check math.
- **Rounding tolerance:** Totals and line-item math allow a difference of up to `0.01` (`MONEY_TOLERANCE = 0.01` in `src/lib/checks.ts`).
- **Date rules:** Dates must be valid `YYYY-MM-DD` calendar dates (evaluated against the server's UTC date). Future invoice dates, invoice dates older than `365` days (`MAX_AGE_DAYS = 365`), and due dates earlier than the invoice date are flagged.
- **Duplicate definition:** An invoice is treated as a duplicate when the normalized vendor name (lowercase, ignoring punctuation, spaces, and whole words `Ltd`/`Limited`) and normalized invoice number (lowercase, ignoring spaces and dashes) match an already-approved row in Postgres.
- **Human-in-the-loop approval:** A clerk reviews extracted fields beside the original document, edits mistakes if needed, clicks **Re-check**, and approves only when all checks pass. The server always re-runs all checks inside `POST /api/approve` before saving.
- **Scope:** Single-workflow tool without a dashboard, sidebar, login system, or fake data.

## What I built and how to run it

- **Live demo:** https://invoice-checker-delta.vercel.app/
- **Repository:** https://github.com/premramole/invoice-checker

### Stack
- **Framework:** Next.js `16.5.3` (App Router) + React `19.3.1` + TypeScript `^5`
- **Styling:** Tailwind CSS `4.3.3`
- **AI extraction (server-only):** Google Gemini via `@google/genai` (`^3.12.0`), defaulting to `gemini-3.5-flash-lite`
- **Database:** PostgreSQL via `pg` (`^8.23.1`), hosted on Neon (free tier)
- **Hosting:** Vercel (free tier)

### Project structure
- `src/app/page.tsx` — Upload screen (drag-and-drop or browse for PDF, PNG, JPG, WebP up to 10 MB) that transitions to the review screen after extraction.
- `src/components/InvoiceReview.tsx` — Side-by-side view: sticky original invoice preview on the left, verdict badge, reasons list, editable fields/line items, **Re-check**, and **Approve invoice** on the right.
- `src/app/api/extract/route.ts` — Validates upload, sends file bytes to Gemini with a strict JSON schema (`temperature: 0`), normalizes the response, and runs `evaluateInvoice`.
- `src/app/api/check/route.ts` — Re-runs rule checks and Postgres duplicate lookup on edited invoice fields.
- `src/app/api/approve/route.ts` — Refuses approval if `DATABASE_URL` is missing (`503`), re-runs all checks server-side (`409` if not `ready`), inserts into Postgres inside a transaction with an advisory lock on the normalized key, and returns `409` on duplicate conflicts (`DuplicateInvoiceError` or `23505`).
- `src/lib/checks.ts` — Pure TypeScript rules (missing fields, negative amounts, line-item and subtotal/tax/total math, date checks).
- `src/lib/normalize.ts` — Helper functions `normalizeVendor` (lowercase, ignores punctuation, spaces, and `Ltd`/`Limited`) and `normalizeInvoiceNumber` (lowercase, ignores spaces and dashes).
- `src/lib/db.ts` — Postgres pool helper (`pg`); auto-creates the `invoices` table and checks duplicates with matching SQL regex expressions so already-approved rows are caught too. Uses SSL for non-local hosts and disables SSL for `localhost` / `127.0.0.1`.
- `src/lib/evaluate.ts` — Normalizes invoice payloads, runs `runInvoiceChecks`, and checks Postgres for duplicates (honestly returning `Needs review` with `database_not_configured` or `database_error` if the DB is unavailable).
- `src/lib/types.ts` — Shared TypeScript types.

### Run locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your values:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   DATABASE_URL=postgres://user:password@host/database?sslmode=require
   ```
   The `invoices` table and unique duplicate index are created automatically on the first check or approval.
3. Start the dev server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`.

### Available scripts
- `npm run dev` — Start Next.js development server
- `npm run build` — Build for production
- `npm run start` — Run the production build
- `npm run lint` — Run ESLint

### Known limits
- **No login or user roles:** Anyone with the app URL can upload, check, and approve invoices. There is no record of *which* clerk approved an invoice.
- **No history or dashboard page:** Approved invoices are saved in Postgres, but there is no UI screen to browse, search, export, or reverse past approvals.
- **No persistent file storage:** The invoice preview uses a temporary browser `blob:` URL (`URL.createObjectURL`). Only the extracted JSON fields and `file_name` string are saved in Postgres.
- **No rate limiting:** `/api/extract`, `/api/check`, and `/api/approve` do not limit requests per IP or user.
- **Limited duplicate normalization:** Matching ignores case, spaces, punctuation, and `Ltd`/`Limited` in vendor names, plus case, spaces, and dashes in invoice numbers (and catches already-approved rows at both check and approve time). Other variations like `"Inc"`/`"Corp"`, spelling typos, leading zeros (`"INV-01"` vs `"INV-1"`), or same amount + date are not caught yet.
- **Strict date format:** Dates must be `YYYY-MM-DD`; other formats returned by AI or entered manually are flagged as `invalid_date`.
- **No tax-rate, currency, PO, or vendor allow-list checks:** Code checks arithmetic and dates only.
- **Upload size limit on Vercel:** The app validates files up to 10 MB, but Vercel serverless functions enforce a smaller request body limit on free plans, so large files may be rejected by the platform before reaching `/api/extract`.
- **AI availability and accuracy:** Depends on the Gemini free tier (`gemini-3.5-flash-lite`), which can return temporary `503`/`429` errors during high demand and can misread blurry, tilted, or low-contrast scans.
- **Use made-up data only:** Uploaded invoices are sent to Gemini's free tier, so only synthetic/made-up invoices should be uploaded for now.
- **No warning overrides:** A clerk cannot override a flagged warning — every issue must be resolved and re-checked before **Approve invoice** is enabled, and `POST /api/approve` rejects non-`ready` invoices with `409`.
- **No automated test suite in the repo:** There is no `npm test` script in `package.json`.
- A misspelled vendor name (for example "Limted") still gets past the duplicate check. Next step: warn when the amount and date match an approved invoice, even if the name differs.
## How I checked it works

See [VERIFICATION_LOG.md](./VERIFICATION_LOG.md) for the recorded results from running the 7 synthetic test invoices (`01_clean.pdf` through `07_two_pages.pdf`, generated with Claude) and the two variation checks that originally missed duplicates before the normalization fix.

During development, fix verification, and deployment checks:
- `npm run lint` and `npm run build` passed.
- Unit tests for `normalizeVendor` / `normalizeInvoiceNumber` and read-only SQL tests against the existing approved Neon rows passed (catching `Ltd` vs `Limited`, punctuation/case/spaces, and `BW-1042` vs `BW1042` without approving anything new).
- A live smoke check against `https://invoice-checker-delta.vercel.app/` verified `GET /` (`200`), `POST /api/check` against Neon Postgres (valid invoice returned `Ready to approve`; bad math + future date + reversed due date returned `Needs review`), and `POST /api/extract` with a generated test PDF (`200` with extracted fields and `Ready to approve`).
- `POST /api/approve` was intentionally not called during the automated deploy check so the production Neon table stayed clean.

## How I used AI tools

- **Antigravity:** Built and edited the application code, ran lint/build/unit rule checks, initialized the local Git repo and pushed to GitHub (excluding `.env.local` and `node_modules`), diagnosed the cached Neon password error, and checked the live Vercel deployment endpoints.
- **Claude:** Helped with planning, setup guidance, and generating the 7 test invoice files listed in `VERIFICATION_LOG.md`.
- **Me:** I set up Neon and ran the browser tests myself.

## What I'd do next with more time

- Add clerk authentication (login, roles, and recording who approved each invoice).
- Add an audit trail and a simple read-only list of approved/rejected invoices with search and CSV export.
- Store uploaded invoice files securely in object storage (so reviewers can reopen the original file after refreshing).
- Normalize vendor names and invoice numbers further (e.g. stripping punctuation / suffixes) and warn on near-duplicates (same vendor, same amount, close date).
- Parse common regional date formats (`DD/MM/YYYY`, `MM/DD/YYYY`) safely while confirming ambiguous dates with the clerk.
- Add automated unit and API integration tests (`npm test`) and rate limiting on `/api/extract`.
- Add Purchase Order (PO) matching, approved vendor list checks, and configurable tax-rate/spending-limit rules.

## Demo:https://youtu.be/W9DfwdaFNho?si=29blsVQzxK2ihjLW
