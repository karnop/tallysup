# Lekha Desk — Simple Annual Pricing & Plan Validity Plan

**Pricing Model:** Single **₹1,999 / year** plan, collected offline (UPI / NEFT during physical outreach), plus **free trial / free access** for initial customers. Zero payment gateway complexity until you have 50+ paying CAs.

---

## 1. MongoDB `users` Document Changes (Just 2 Fields)

Add 2 simple fields directly on the existing `users` collection in MongoDB Atlas (easy to edit in 5 seconds via Atlas UI):

```json
{
  "_id": "ObjectId(...)",
  "email": "ca@firm.in",
  "name": "CA Sharma",
  "password_hash": "$2a$...",
  "plan": "trial",                        // "trial" | "annual" | "free"
  "plan_expires_at": "2026-12-27T00:00:00Z", // ISODate (ignored when plan == "free")
  "created_at": "2026-12-13T00:00:00Z"
}
```

### How You Manage Customers in MongoDB Atlas
- **New Signup (Automatic):** Every new user automatically gets `plan: "trial"` and `plan_expires_at: now + 14 days` (configurable via `DEFAULT_TRIAL_DAYS=14` in Railway env vars — set to `30` or `90` anytime for launch promos!).
- **Early Free / VIP CA (or your own account):** Set `plan: "free"` in Atlas → never expires.
- **CA Pays ₹1,999 Offline (UPI / NEFT):** In Atlas, set `plan: "annual"` and set `plan_expires_at` to `today + 1 year` → unlocked immediately on their next request (no re-login needed!).

---

## 2. Enforcement Rule (Soft-Lock, Not Hard-Lock)

Instead of blocking login completely, **let expired users still log in and view past statements**, and block **only value actions**:

| Action | Allowed When Expired? | Behavior When Expired |
| :--- | :---: | :--- |
| `GET /auth/me`, `GET /statements` | **Yes** | Lets CA see their account & expired banner clearly |
| `POST /parse` (Web PDF upload) | **No** | Returns `402 Payment Required` (`error: "PLAN_EXPIRED"`, message: `"Your plan has expired. Please contact sales to renew."`) |
| `POST /export-xml` (Tally XML download) | **No** | Returns `402 Payment Required` (`PLAN_EXPIRED`) |
| **WhatsApp PDF forward** | **No** | Skips parsing and replies: `"Your Lekha Desk plan has expired. Please contact sales to renew (₹1,999/year)."` |

### Exact Validity Check (`user.IsPlanActive()`)
```text
if user.Plan == "free"  -> ACTIVE (unlimited)
if user.PlanExpiresAt.After(time.Now()) -> ACTIVE
else -> EXPIRED
```
*(One tiny Go middleware `requireActivePlan` wraps `POST /parse` and `POST /export-xml`, and `WhatsAppResolver` runs the exact same check before downloading any PDF from Meta!)*

---

## 3. Minimal UI & API Changes

### Backend (`backend/`)
1. **`repository/user_repo.go`:** Add `Plan string` and `PlanExpiresAt time.Time` to `User` struct + `IsPlanActive() bool` helper.
2. **`resolver/auth_resolver.go`:**
   - On `Signup`: set `Plan = "trial"` and `PlanExpiresAt = now + DEFAULT_TRIAL_DAYS` (default 14 days).
   - Return `plan`, `plan_expires_at`, and `is_plan_active` in `UserDTO` (`GET /auth/me`, `/auth/login`, `/auth/signup`).
3. **`api/middleware.go` & `api/server.go`:**
   - Add `requireActivePlan` middleware on `POST /parse` and `POST /export-xml` returning `402` with:
     `{ "error": "PLAN_EXPIRED", "message": "Your plan is expired, please contact sales." }`
4. **`resolver/whatsapp_resolver.go`:**
   - Before downloading a forwarded PDF, load the linked user and check `IsPlanActive()`. If expired, skip download/parse and reply on WhatsApp:
     `"Your plan is expired, please contact sales to renew (₹1,999/year): https://lekhadesk.in/contact"`

### Frontend (`frontend/`)
1. **`lib/auth.ts`:** Add `plan`, `plan_expires_at`, `is_plan_active` to `AuthUser`.
2. **`components/Workspace.tsx`:**
   - If `!user.is_plan_active`, display a clean top banner:
     **"Your plan is expired, please contact sales."** with a link to `/contact` (or WhatsApp sales).
   - If a `402` comes back from `/parse` or `/export-xml`, display the exact error message cleanly.
   - *(Optional subtle touch)* Show a small pill in Navbar when on trial (e.g., `Trial • 12 days left`).
3. **`app/pricing/page.tsx`:** Update the pricing card from placeholder to **`₹1,999 / year`** (+ 14-day free trial + Contact Sales CTA).

---

## 4. Build Order (Takes ~15 Minutes)
1. Update `User` model + `Signup` trial default + `UserDTO` in `backend/`.
2. Add `requireActivePlan` middleware on `/parse` & `/export-xml` + validity check in `WhatsAppResolver`.
3. Add expired banner + trial badge in `Workspace.tsx` & update `/pricing` to `₹1,999 / year`.
4. Verify `go build` + `next build` → `git push` → auto-deploys to Railway & Vercel!
