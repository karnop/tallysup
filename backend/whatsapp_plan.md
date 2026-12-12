# TallySup — Backend WhatsApp Multi-PDF Ingestion Plan

**Goal:** Let a CA link their WhatsApp number once, then forward 1 or many bank statement PDFs to TallySup on WhatsApp. The backend parses each PDF immediately, applies their saved auto-fill ledger rules, saves only the parsed JSON into MongoDB `statements` (`source: "whatsapp"`), deletes the raw PDF, and replies with a link to review & export XML on the web.

---

## 1. Architecture Fit (`api/` → `resolver/` → `repository/`)

Zero external WhatsApp SDKs needed — Meta's WhatsApp Cloud API is just 3 standard HTTP calls using Go's `net/http`.

```text
[CA forwards 1..N PDFs on WhatsApp]
        │
        ▼ (HTTPS POST + X-Hub-Signature-256)
backend/api/whatsapp_handler.go
  - GET  /webhooks/whatsapp      (Meta verification challenge)
  - POST /webhooks/whatsapp      (Verify HMAC -> return 200 OK immediately -> goroutine)
  - GET  /whatsapp/status        (JWT: check linked phone)
  - POST /whatsapp/link-code     (JWT: generate 6-digit code, zero SMS cost)
  - DELETE /whatsapp/unlink      (JWT: unlink phone)
        │
        ▼
backend/resolver/whatsapp_resolver.go
  - Dedupe on Meta wamid (prevents duplicate statements on webhook retries)
  - Handle "LINK 482910" -> bind phone_e164 to user_id
  - Handle PDF document -> download from Meta Media API -> call existing StatementResolver.ParsePDF()
  - Handle password-protected PDF -> save temporary pending media_id -> ask CA to reply with password
  - Reply on WhatsApp with parsed summary + web inbox link
        │
        ▼
backend/repository/whatsapp_repo.go
  - whatsapp_links      (phone_e164 <-> user_id)
  - whatsapp_link_codes (10-min TTL 6-digit linking codes)
  - whatsapp_pending    (15-min TTL pending password-protected media_id)
  - whatsapp_events     (24-hr TTL processed wamid deduplication)
```

---

## 2. MongoDB Collections (All Lightweight, Auto-Expiring via TTL Indexes)

1. **`whatsapp_links`** (permanent until unlinked)
   ```json
   { "_id": "ObjectId", "phone_e164": "9198XXXXXXXX", "user_id": "hexUserID", "verified_at": "ISODate" }
   ```
   - Unique index on `phone_e164` and `user_id` (1 phone ↔ 1 CA account for MVP).

2. **`whatsapp_link_codes`** (MongoDB TTL index: auto-deletes after **10 minutes**)
   ```json
   { "_id": "ObjectId", "code": "482910", "user_id": "hexUserID", "expires_at": "ISODate" }
   ```
   - *Why this pattern:* Instead of paying for SMS OTPs, the CA clicks **"Connect WhatsApp"** in TallySup web → sees a 1-click **`Open WhatsApp`** button pre-filled with `LINK 482910` → hits Send → linked in 2 seconds at ₹0 cost.

3. **`whatsapp_pending`** (MongoDB TTL index: auto-deletes after **15 minutes**)
   ```json
   { "_id": "ObjectId", "phone_e164": "9198XXXXXXXX", "user_id": "hexUserID", "media_id": "meta-media-id", "filename": "IDFC_Nov.pdf", "expires_at": "ISODate" }
   ```
   - Used **only** when a forwarded PDF is password-protected. Raw PDF is still never stored in our DB — we re-download from Meta using `media_id` once the CA replies with the password.

4. **`whatsapp_events`** (MongoDB TTL index: auto-deletes after **24 hours**)
   ```json
   { "_id": "wamid.HBgM...", "created_at": "ISODate" }
   ```
   - Guarantees idempotency: if Meta retries a webhook delivery, the duplicate `wamid` is ignored.

---

## 3. Exact Message Flows & Edge Cases

### Flow A: Linking a CA's WhatsApp Number (One-Time)
1. CA opens TallySup web → clicks **`Connect WhatsApp`** in Navbar.
2. Frontend calls `POST /whatsapp/link-code` → gets `{ code: "482910", wa_link: "https://wa.me/91XXXXXXXXXX?text=LINK%20482910" }`.
3. CA clicks the link (or sends `LINK 482910` to the bot).
4. Backend matches `482910` in `whatsapp_link_codes`, saves `whatsapp_links`, deletes the code, and replies:
   > *"✅ WhatsApp linked to your TallySup account! Forward any digital bank statement PDF here."*

### Flow B: Forwarding 1 or Multiple PDFs
1. CA forwards 1..5 PDFs in WhatsApp. Meta sends 1 webhook event per PDF.
2. `POST /webhooks/whatsapp` verifies `X-Hub-Signature-256`, responds `200 OK` immediately (Meta requires `< 5s`), and processes each message in a goroutine.
3. Resolver checks `whatsapp_events` (`wamid`) → looks up `user_id` in `whatsapp_links`.
4. Validates `document.mime_type == "application/pdf"` (rejects photos/non-PDFs with a friendly message).
5. Downloads PDF from Meta Media API (`GET /v21.0/{media_id}` → `GET {media_url}` with Bearer token).
6. Calls our **existing** `StatementResolver.ParsePDF(ctx, userID, reader, filename, "")` with `source = "whatsapp"`:
   - Auto-applies the CA's saved `ledger_rules`
   - Saves parsed JSON to MongoDB `statements`
   - Deletes the temporary PDF file immediately
7. Replies on WhatsApp:
   - **100% Verified:** *"✅ Parsed `HDFC_Apr.pdf` — 85 rows (100% Balance Verified). Review & export XML: {APP_PUBLIC_URL}"*
   - **With Mismatches:** *"⚠️ Parsed `File.pdf` — 162 rows (20 balance mismatches flagged). Review here: {APP_PUBLIC_URL}"*
   - **Scanned PDF:** *"❌ `Scan.pdf` appears to be a scanned image PDF. Please forward the digital PDF from netbanking."*

### Flow C: Password-Protected PDF via WhatsApp
1. `ParsePDF` returns `PASSWORD_REQUIRED`.
2. Backend saves `{ phone_e164, user_id, media_id, filename }` to `whatsapp_pending` (15-min TTL).
3. Bot replies:
   > *"🔒 `IDFC_Nov.pdf` is password-protected. Reply with the password to unlock and parse it."*
4. CA replies `30042004`.
5. Backend sees a pending item for that phone, re-downloads `media_id` from Meta, runs `ParsePDF(..., "30042004")`:
   - If `INVALID_PASSWORD`: keeps pending item and replies *"❌ Incorrect password for `IDFC_Nov.pdf`. Please try again."*
   - If success: deletes pending item, replies with ✅ summary + web link (password is never stored or logged).

---

## 4. Security & Reliability Guardrails

- **Webhook Signature Verification (`X-Hub-Signature-256`):** Compute `HMAC-SHA256(rawBody, WA_APP_SECRET)` and compare with `hmac.Equal` on every `POST /webhooks/whatsapp` request (skipped only if `WA_APP_SECRET` is empty in local dev, with a startup warning).
- **Async Processing + `200 OK` Fast-Ack:** Never block the webhook HTTP response while Python parses a 10-page PDF — avoids Meta webhook timeouts and retry storms.
- **25 MB Download Cap:** Wrap Meta media download in `io.LimitReader(resp.Body, 25<<20)`.
- **Zero PDF Persistence:** Reuses `StatementResolver.ParsePDF`'s existing `os.CreateTemp` + `defer os.Remove`.

---

## 5. New Environment Variables (`backend/.env.example`)

```env
WA_VERIFY_TOKEN=tallysup-verify-token
WA_ACCESS_TOKEN=your-meta-whatsapp-cloud-api-token
WA_PHONE_NUMBER_ID=your-meta-phone-number-id
WA_APP_SECRET=your-meta-app-secret
WA_BOT_NUMBER=91XXXXXXXXXX
APP_PUBLIC_URL=http://localhost:3000
```

---

## 6. Small Build Order (4 Tight Steps)

1. **Step 1 — Repository (`backend/repository/whatsapp_repo.go`):** Collections + unique & TTL indexes for `whatsapp_links`, `whatsapp_link_codes`, `whatsapp_pending`, and `whatsapp_events`.
2. **Step 2 — Meta Client & Resolver (`backend/resolver/whatsapp_resolver.go`):** Media download, text reply sender, `LINK <code>` handler, PDF parse & password-retry flow (plus tiny `source` param on `StatementResolver.ParsePDF` so web=`"web"` and WhatsApp=`"whatsapp"`).
3. **Step 3 — API Handlers (`backend/api/whatsapp_handler.go` + `server.go` + `main.go`):** Webhook GET/POST with HMAC check + `/whatsapp/status`, `/whatsapp/link-code`, `/whatsapp/unlink`.
4. **Step 4 — Minimal Frontend Touch:** `"Connect WhatsApp"` button/modal in `Navbar` (shows 6-digit code + `wa.me` deep link) and a green `WA` badge on WhatsApp-sourced items in `Sidebar`.

---

## 7. Local Testing Before Deployment
- Create a free **Meta Developer App** → add **WhatsApp** product → use the free Meta Test Phone Number & temporary access token.
- Run `ngrok http 8080` (or `cloudflared tunnel --url http://localhost:8080`) and paste `https://<tunnel>/webhooks/whatsapp` + `WA_VERIFY_TOKEN` in Meta's Webhook settings.
- Send `LINK <code>` and forward a real bank PDF from your phone — watch it parse and appear live in your local `localhost:3000` Statements Inbox!
