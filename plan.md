# TallySup

**Master MVP Plan — Bank Statement PDF → TallyPrime XML SaaS for Indian CAs**

---

## 1. Tech Stack & Architecture

- **Frontend:** Next.js (App Router) + Tailwind CSS (`frontend/`, `:3000`, deployed on Vercel)
- **Backend:** Go (`backend/`, `:8080`) invoking Python (`parse_statement.py`) via `os/exec` (1 Docker container on Railway / Fly.io)
- **Database:** **MongoDB Atlas** (single database for users, parsed statements, auto-fill ledger rules, and WhatsApp links)
- **Auth:** Simple **Email + Password** authentication built directly in Go (`bcrypt` password hashing + signed `JWT` tokens)
- **PDF Storage Policy:** Raw PDFs are processed in a temp file and **deleted immediately** after parsing. Only parsed JSON rows are saved in MongoDB Atlas.

### Go Backend Structure (`api` → `resolver` → `repository`)

```text
tallysup/
├── plan.md
├── backend/
│   ├── main.go                 # Thin entry point: loads env, connects MongoDB, wires repository -> resolver -> api
│   ├── parse_statement.py      # Renamed from parse_hdfc.py (HDFC, IDFC, SCBL, BOB, etc.)
│   ├── api/                    # HTTP layer: routes, handlers, CORS, JWT auth middleware, request/response DTOs
│   ├── resolver/               # Business logic: auth, PDF parsing bridge, balance math, auto-fill rules, Tally XML
│   └── repository/             # Data access layer: MongoDB Atlas client + CRUD for users, statements, ledger_rules
└── frontend/
    └── src/app/
        ├── login/page.tsx      # Email + password login
        ├── signup/page.tsx     # Email + password signup
        └── page.tsx            # Protected dashboard: upload, statements inbox, editable table, XML export
```

---

## 2. MongoDB Atlas Collections (4 Collections)

1. **`users`**
   ```json
   { "_id": "ObjectId", "email": "ca@firm.in", "password_hash": "$2a$...", "name": "CA Sharma", "created_at": "ISODate" }
   ```
2. **`statements`** *(powers both web history & Phase 8 WhatsApp multi-PDF inbox)*
   ```json
   {
     "_id": "ObjectId",
     "user_id": "ObjectId",
     "source": "web | whatsapp",
     "filename": "HDFC_Apr2025.pdf",
     "bank_ledger_name": "HDFC Bank",
     "status": "needs_review | exported",
     "opening_balance": "14109.95",
     "summary": { "total_rows": 85, "invalid_rows": 0, "is_fully_verified": true, "total_withdrawal": "189017.40", "total_deposit": "182102.39", "closing_balance": "7194.94" },
     "rows": [ { "id": 0, "date": "2025-04-01", "narration": "...", "withdrawal": "450.00", "deposit": "0.00", "balance": "...", "voucher_type": "Payment", "counter_ledger": "Suspense A/c", "included": true } ],
     "created_at": "ISODate"
   }
   ```
3. **`ledger_rules`** *(Auto-Fill Ledger Rules — explained below)*
   ```json
   { "_id": "ObjectId", "user_id": "ObjectId", "keyword": "BAJAJ", "voucher_type": "Payment", "counter_ledger": "Loan EMI", "created_at": "ISODate" }
   ```
4. **`whatsapp_links`** *(Phase 8)*
   ```json
   { "_id": "ObjectId", "phone_e164": "+9198XXXXXXXX", "user_id": "ObjectId", "verified_at": "ISODate" }
   ```

---

## 3. What "Auto-Fill Ledger" Means (Simple Example)

Right now, when a CA uploads a bank statement, every normal withdrawal defaults to **`Suspense A/c`**. On an 85-row statement, the CA still has to manually type the real Tally ledger name for recurring items (e.g., `BAJAJ FIN` → `Loan EMI`, `AIRTEL` → `Telephone Expenses`, `GST` → `GST Payable`).

With **Auto-Fill Ledger Rules**:
1. The first time the CA filters rows containing **`BAJAJ`** and assigns **`Loan EMI`**, they can tick **"Save as auto-fill rule"**.
2. We store `{ keyword: "BAJAJ", counter_ledger: "Loan EMI" }` in MongoDB (`ledger_rules`).
3. **Next month**, when the CA uploads a new statement, the Go `resolver` checks each row's narration against their saved rules before returning the table — any row containing `BAJAJ` is **automatically pre-filled with `Loan EMI`** instead of `Suspense A/c`.

No AI or LLM needed — just fast, predictable keyword matching that saves CAs most of their repetitive typing every month.

---

## 4. Small, Sequential Build Phases (One by One)

### Phase 1 — Core Parser, Balance Math & Local UI *(Done)*
- Python parser working across HDFC, IDFC FIRST, SCBL, BOB, and synthetic PDFs.
- Go `/parse` & `/export-xml` with integer-paise balance checksum and TallyPrime Mirror Rule XML.
- Next.js single page with inline editing on all fields and live balance recalculation.

### Phase 2 — Go Architecture Refactor (`api` → `resolver` → `repository`) + MongoDB Atlas Setup
- Rename `parse_hdfc.py` → `parse_statement.py`.
- Refactor `backend/main.go` into clean `api/`, `resolver/`, and `repository/` packages.
- Add MongoDB Atlas driver + `.env` config (`MONGO_URI`, `MONGO_DB`, `JWT_SECRET`) and verify DB connection on startup.
- Verify existing `/parse` and `/export-xml` work identically after refactor.

### Phase 3 — Backend Email + Password Auth
- `repository/user_repo.go`: create user, find user by email (unique index on `email`).
- `resolver/auth_resolver.go`: `bcrypt` password hashing/verification + JWT signing/validation.
- `api/auth_handler.go` & `api/middleware.go`:
  - `POST /auth/signup` (email, password, name) → returns JWT + user info
  - `POST /auth/login` (email, password) → returns JWT + user info
  - `GET /auth/me` (protected) → returns logged-in user
  - JWT middleware protecting `/parse`, `/export-xml`, and future endpoints.

### Phase 4 — Frontend Auth Layer
- Add `/login` and `/signup` pages in Next.js.
- Store JWT cleanly and send `Authorization: Bearer <token>` on every API call.
- Protect `/` (redirect unauthenticated users to `/login`) and add top navbar with user email + **Logout** button.

### Phase 5 — Statements Inbox & Persistence (MongoDB `statements`)
- On `POST /parse`, save the parsed statement JSON to MongoDB `statements` under `user_id` (and still delete the raw PDF immediately).
- Add endpoints: `GET /statements` (list user's statements), `GET /statements/{id}`, `PUT /statements/{id}` (save edited rows/bank ledger), `DELETE /statements/{id}`.
- Add a simple **Statements Inbox** sidebar/list in the frontend so users can switch between uploaded statements and resume editing anytime.

### Phase 6 — Search, Bulk Ledger Assign & Auto-Fill Rules
- Add a search/filter bar above the transaction table + **"Apply Counter-Ledger to all matching rows"** button + **"Save as auto-fill rule"** checkbox.
- Add `GET /rules`, `POST /rules`, `DELETE /rules/{id}` backed by MongoDB `ledger_rules`.
- Update `resolver` to automatically apply the user's `ledger_rules` during `POST /parse`.

### Phase 7 — TallyPrime Real Import Verification & Production Deploy
- Test generated `.xml` on a Windows laptop running TallyPrime (confirm 0 errors in `tally.imp`, verify Day Book & Bank Ledger closing balance, test duplicate re-import).
- Add `backend/Dockerfile` (Go binary + Python `.venv`) and deploy backend to Railway/Fly.io + frontend to Vercel with restricted CORS.

### Phase 8 — WhatsApp Multi-PDF Ingestion
- Add `whatsapp_links` collection + phone linking UI.
- Add `POST /webhooks/whatsapp` in Go: download PDFs from Meta Media API → parse immediately → apply `ledger_rules` → save to MongoDB `statements` (`source: "whatsapp"`) → delete raw PDFs → reply with web inbox link.
