# Lekha Desk — Tally Ledger Import & Autocomplete Plan (Post-MVP Fast Follow)

**Verdict:** You do **NOT** need this before showing `lekhadesk.in` to your first 5–10 CAs, because `Suspense A/c`, `Cash`, inline typing, and Auto-Fill Rules already work end-to-end today. However, it is **very easy to build (~30–45 mins)** and is the #1 quality-of-life upgrade once CAs start using Lekha Desk on real clients.

---

## 1. Why CAs Eventually Want This
- A typical Indian GST client in TallyPrime has **100–500+ ledgers** (customers, vendors, expense heads, loans, banks).
- TallyPrime's `Alt + O` XML import is **exact-string sensitive**: typing `Staff Welfare Expenses` when Tally has `Staff Welfare Exp.` causes Tally to reject that voucher.
- Exporting ledgers from TallyPrime takes a CA **10 seconds**:
  `Gateway of Tally → Alt + E (Export) → Masters → File Format: XML → Master.xml`

---

## 2. How It Works (Zero Bloat — ~90 Lines Total)

### Backend (`backend/` — Pure Go `encoding/xml`, No Python Needed)
1. **MongoDB Collection (`user_ledgers`):**
   ```json
   {
     "_id": "ObjectId",
     "user_id": "hexUserID",
     "ledgers": [
       { "name": "HDFC Bank - 4321", "parent": "Bank Accounts" },
       { "name": "Staff Welfare Exp.", "parent": "Indirect Expenses" },
       { "name": "Cash", "parent": "Cash-in-Hand" }
     ],
     "updated_at": "ISODate"
   }
   ```
   *(Optional future upgrade: key by `(user_id, client_name)` once CAs manage multiple clients inside Lekha Desk.)*

2. **2 Protected Endpoints:**
   - `POST /ledgers/import` — accepts Tally's `Master.xml` upload, extracts every `<LEDGER NAME="...">` and `<PARENT>` in ~2ms using Go's `encoding/xml`, deduplicates, and upserts into `user_ledgers`.
   - `GET /ledgers` — returns the user's imported ledgers (always merged with `Suspense A/c`, `Cash`, and any ledgers already used in their `ledger_rules`).

### Frontend (`frontend/` — Zero Friction, Still Allows Typing!)
1. **Import Button:** Small `"Import Tally Masters (XML)"` button in the Sidebar (next to Auto-Fill Rules) showing `X ledgers loaded`.
2. **Smart Autocomplete (`<datalist>` / Searchable Dropdown):**
   - **Bank Ledger input:** Autocompletes ledgers whose `parent` is `Bank Accounts` / `Bank OD A/c`.
   - **Row Counter-Ledger & Bulk Assign inputs:** Autocompletes all imported Tally ledgers as the CA types (`"staf"` → `Staff Welfare Exp.`).
   - **Fallback:** If a CA hasn't uploaded `Master.xml`, it still behaves as a normal text input pre-seeded with `Suspense A/c`, `Cash`, and their saved Auto-Fill Rule ledgers.

---

## 3. Recommended Timing
1. **Now:** Launch and onboard your first 5–10 CAs on `https://lekhadesk.in` via physical outreach.
2. **Next (Fast Follow #1):** Build this 30-minute `Master.xml` import as soon as a CA asks for ledger autocomplete (and optionally add a simple Client selector so each client's Tally ledgers stay separate).
