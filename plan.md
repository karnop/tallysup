# Phase 1 MVP — Lean Implementation Plan (HDFC Only)
**Goal:** Validate the core **HDFC Bank PDF → Table Review → TallyPrime `.xml`** flow locally with the smallest possible codebase.  
**Scope:** Strictly **2 folders**, **3 core files**, **2 Go endpoints**, **1 bank (HDFC)**. Zero database, zero sessions, zero auth, zero over-engineering.

---

## 1. Architecture & Folder Structure

```text
tallysup/
├── plan.md
├── backend/
│   ├── go.mod
│   ├── main.go              # ~120–150 lines: HTTP server on :8080 with POST /parse & POST /export-xml
│   ├── parse_hdfc.py        # ~40–60 lines: HDFC PDF -> raw JSON rows on stdout
│   └── requirements.txt     # pdfplumber, pikepdf
└── frontend/                # Next.js (App Router) + Tailwind CSS on :3000
    ├── package.json
    └── src/app/
        └── page.tsx         # Single page: upload, React useState table, ledger edits, download XML
```

### 4-Step Flow
1. **Upload:** User uploads an HDFC PDF (with optional password) on `localhost:3000`.
2. **Parse & Validate (`POST /parse`):** Next.js sends the PDF to Go (`localhost:8080`). Go runs `parse_hdfc.py`, normalizes Indian numbers, runs the running balance checksum, auto-classifies `Contra`/`Payment`/`Receipt`, and returns clean JSON rows.
3. **Review & Edit (React `useState`):** Next.js renders the rows in a simple table with a top summary bar (totals + green **"100% Balance Verified"** badge or red mismatch highlights). User enters the **Bank Ledger Name** (default `HDFC Bank`) and edits any row's **Counter-Ledger** (default `Suspense A/c` or `Cash`) or **Voucher Type**.
4. **Export (`POST /export-xml`):** User clicks **Download Tally XML**. Next.js POSTs the edited JSON rows + `bank_ledger_name` back to Go → Go builds the TallyPrime `.xml` and downloads `hdfc_tally.xml`.

*(Stateless backend: React `useState` is the only state. No session store or DB needed.)*

---

## 2. Data Contracts

### 2.1 `parse_hdfc.py` → `main.go` (`stdout` JSON)
Go passes `pdf_path` as an arg and optional password via `PDF_PASSWORD` env var (so passwords stay out of CLI args).

**Success (exit `0`):**
```json
{
  "opening_balance": "1,25,000.00",
  "rows": [
    {
      "date": "01/04/25",
      "narration": "UPI-SWIGGY-1234567890 PAYMENT FROM PHONE",
      "withdrawal": "450.00",
      "deposit": "",
      "balance": "1,24,550.00"
    }
  ]
}
```

**Error (exit `1`, JSON on `stdout`):**
```json
{
  "error": "SCANNED_PDF_UNSUPPORTED | PASSWORD_REQUIRED | INVALID_PASSWORD | PARSE_ERROR",
  "message": "Scanned PDF not supported in Phase 1"
}
```

### 2.2 `POST /parse` (Next.js → Go)
- **Request:** `multipart/form-data` (`file`: HDFC PDF, `password`: optional string)
- **Response (`200 OK`):**
```json
{
  "summary": {
    "total_rows": 42,
    "invalid_rows": 0,
    "is_fully_verified": true,
    "total_withdrawal": "84500.00",
    "total_deposit": "210000.00",
    "opening_balance": "125000.00",
    "closing_balance": "250500.00"
  },
  "rows": [
    {
      "id": 0,
      "date": "2025-04-01",
      "narration": "UPI-SWIGGY-1234567890 PAYMENT FROM PHONE",
      "withdrawal": "450.00",
      "deposit": "0.00",
      "balance": "124550.00",
      "is_valid": true,
      "balance_diff": "0.00",
      "voucher_type": "Payment",
      "counter_ledger": "Suspense A/c"
    }
  ]
}
```

### 2.3 `POST /export-xml` (Next.js → Go)
- **Request (`application/json`):**
```json
{
  "bank_ledger_name": "HDFC Bank",
  "educational_mode": false,
  "rows": [
    {
      "id": 0,
      "date": "2025-04-01",
      "narration": "UPI-SWIGGY-1234567890 PAYMENT FROM PHONE",
      "withdrawal": "450.00",
      "deposit": "0.00",
      "voucher_type": "Payment",
      "counter_ledger": "Suspense A/c"
    }
  ]
}
```
- **Response (`200 OK`):** `Content-Type: application/xml`, `Content-Disposition: attachment; filename="hdfc_tally.xml"`.

---

## 3. HDFC Parsing & Validation Strategy

### Standard HDFC Statement Columns
HDFC digital statements follow a consistent 7-column layout:
`Date | Narration | Chq./Ref.No. | Value Dt | Withdrawal Amt. | Deposit Amt. | Closing Balance`

### Rules in `parse_hdfc.py`
1. **Unlock & Scanned Guard:** Open with `pikepdf` (into `BytesIO`), then `pdfplumber`. If average characters/page `< 50`, return `SCANNED_PDF_UNSUPPORTED`.
2. **Table Extraction:** Extract tables across all pages with `pdfplumber` (default `lines`, fallback to `text` if HDFC PDF is borderless).
3. **Date Anchor Rule:** Only start a new row when column `0` matches HDFC's date pattern (`DD/MM/YY` or `DD/MM/YYYY`). This automatically skips HDFC headers, branch addresses, repeated page headers, footers, and statement summaries.
4. **Multi-Line Narration Stitching:** If a row has an empty column `0` (no date), empty Withdrawal/Deposit/Balance cells, and text in column `1` (Narration) — and isn't a footer/header line — append that text to the previous transaction's `narration`.
5. **Opening Balance:** Grab the `Opening Balance` value if present in the statement summary/header; otherwise Go derives it from Row 0 (`Row0.Balance + Row0.Withdrawal - Row0.Deposit`) and validates from Row 1 onward.

### Rules in `main.go`
1. **Indian Number Parsing (`int64` paise):** Strip commas (`1,45,000.00` → `14500000` paise) and handle empty/`-` as `0`. Using integer paise avoids float rounding bugs.
2. **Running Balance Checksum:** For every row, verify `PrevBalance - Withdrawal + Deposit == CurrentBalance`. Set `is_valid` and `balance_diff` (formatted to 2 decimals).
3. **Deterministic Classification:**
   - Narration contains `ATW`, `ATM`, `CASH WDL`, or `SELF` → `Contra` (Counter-Ledger: `Cash`)
   - `Withdrawal > 0` → `Payment` (Counter-Ledger: `Suspense A/c`)
   - `Deposit > 0` → `Receipt` (Counter-Ledger: `Suspense A/c`)

---

## 4. TallyPrime XML Structure & Testing

### Bank Statement Mirror Rule & Sign Conventions
In TallyPrime XML, all `<AMOUNT>` entries in a `<VOUCHER>` must sum to `0.00`:
- **Debit (Dr):** `<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>`, `<AMOUNT>-1000.00</AMOUNT>` (negative)
- **Credit (Cr):** `<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>`, `<AMOUNT>1000.00</AMOUNT>` (positive)

| Bank PDF Event | Voucher Type | Debit (`Yes`, `-Amount`) | Credit (`No`, `+Amount`) |
| :--- | :--- | :--- | :--- |
| **Withdrawal** | `Payment` | Counter-Ledger (`Suspense A/c`) | Bank Ledger (`HDFC Bank`) |
| **Deposit** | `Receipt` | Bank Ledger (`HDFC Bank`) | Counter-Ledger (`Suspense A/c`) |
| **ATM / Cash Wdl / Self** | `Contra` | `Cash` | Bank Ledger (`HDFC Bank`) |

### XML Template
```xml
<ENVELOPE>
  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <VOUCHER REMOTEID="{uuid}" VCHTYPE="Payment" ACTION="Create" OBJVIEW="Accounting Voucher View">
            <DATE>20250401</DATE>
            <EFFECTIVEDATE>20250401</EFFECTIVEDATE>
            <GUID>{uuid}</GUID>
            <VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>
            <PARTYLEDGERNAME>HDFC Bank</PARTYLEDGERNAME>
            <NARRATION>UPI-SWIGGY-1234567890 PAYMENT FROM PHONE</NARRATION>
            <PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>
            <ISINVOICE>No</ISINVOICE>
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>Suspense A/c</LEDGERNAME>
              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
              <AMOUNT>-450.00</AMOUNT>
            </ALLLEDGERENTRIES.LIST>
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>HDFC Bank</LEDGERNAME>
              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
              <AMOUNT>450.00</AMOUNT>
            </ALLLEDGERENTRIES.LIST>
          </VOUCHER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>
```

- **Deterministic `<GUID>` & `<REMOTEID>`:** UUID v5 computed from `{row_id}|{date}|{voucher_type}|{amount_paise}|{narration}` so Phase 2 can support 1-Click Undo (`ACTION="Delete"`).
- **XML Safety:** Go's `encoding/xml` handles `&`, `<`, `>` escaping in narrations automatically; strip any stray control chars.
- **TallyPrime Educational Mode Testing (1st, 2nd, 31st dates):** Optional `"Educational Mode"` checkbox on the UI passes `educational_mode: true` to `/export-xml`, which clamps days `3..30` → `02` of the same month so any real HDFC PDF can be imported via `Alt + O` and verified in TallyPrime Educational Mode (0 errors in `tally.imp`, matching `HDFC Bank` closing balance).

---

## 5. Build Order (3 Tight Milestones)

1. **Milestone 1 — `backend/parse_hdfc.py`:** Test standalone against a real HDFC PDF until every row, wrapped narration, and balance extracts cleanly as JSON.
2. **Milestone 2 — `backend/main.go`:** Wire `POST /parse` (exec Python + paise checksum + classification) and `POST /export-xml` (Tally XML generation). Test with `curl` and import `hdfc_tally.xml` into TallyPrime Educational Mode.
3. **Milestone 3 — `frontend/src/app/page.tsx`:** Build the single Next.js page (upload + password field + summary bar + editable table + Download Tally XML button) and run an end-to-end browser test.

---

## 6. Quick Decisions Before Coding
1. **HDFC sample PDF:** Do you have a real HDFC statement PDF ready to test Milestone 1 right away?
2. **Tally Ledgers:** Assume `HDFC Bank`, `Cash`, and `Suspense A/c` already exist in your Tally test company (so XML exports vouchers only)?
