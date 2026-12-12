# Lekha Desk — Clean Production Deployment Plan (~₹420/month)

**Goal:** Zero-DevOps, always-on production deployment ("Vercel-level simplicity" for both frontend and backend) with a custom domain (`lekhadesk.in` + `api.lekhadesk.in`), zero cold starts, and zero cron-job hacks.

---

## 1. The Stack & Monthly Cost

| Component | Host | Cost | Why |
| :--- | :--- | :---: | :--- |
| **Frontend (`frontend/`)** | **Vercel** (Hobby) | **₹0 / mo** | Auto-deploys on `git push`, free HTTPS, 1-click custom domain (`lekhadesk.in`). |
| **Backend (`backend/`)** | **Railway** (Hobby) | **~₹420 / mo** (\$5/mo) | The "Vercel for backends": detects `backend/Dockerfile`, auto-deploys on `git push`, **always-on 24/7 (no sleep, no cron job)**, automatic HTTPS + `api.lekhadesk.in`. |
| **Database** | **MongoDB Atlas** (M0) | **₹0 / mo** | Already set up. 512 MB holds tens of thousands of parsed statements. |
| **WhatsApp Cloud API** | **Meta** | **₹0 / mo** | User-initiated service conversations (CA forwarding PDFs) are free. |
| **Custom Domain** | **Cloudflare Registrar / Porkbun** | ~₹600–₹900 / yr | Buy `lekhadesk.in` or `lekhadesk.com` at cost (zero renewal markup). |

*Why Railway over AWS EC2:* AWS Free Tier expires after 12 months and requires managing Ubuntu, Nginx, SSL certs, firewall rules, and systemd yourself. Railway gives you auto-deploy + HTTPS + logs + zero cold starts out of the box for \$5/mo.

---

## 2. Files to Add Before Deploying

1. **`backend/Dockerfile`** (Multi-stage build, ~180 MB):
   - Stage 1 (`golang:1.25-bookworm`): builds static Go binary `lekhadesk-server`.
   - Stage 2 (`python:3.11-slim-bookworm`): installs `pdfplumber` + `pikepdf`, copies `lekhadesk-server` & `parse_statement.py`, listens on Railway's injected `$PORT`.
2. **`backend/.dockerignore`:** Keeps `.env`, `.venv/`, `data/`, and `.git/` out of the Docker image.
3. **`frontend/.env.example`:** Documents `NEXT_PUBLIC_API_URL`.
4. **Multi-Origin CORS in `backend/api/server.go`:** Supports comma-separated `FRONTEND_ORIGIN` (e.g., `https://lekhadesk.in,https://www.lekhadesk.in,http://localhost:3000`).

---

## 3. Step-by-Step Deployment (Takes ~15 Minutes)

### Step 1: Buy Domain (`lekhadesk.in` or `lekhadesk.com`)
- Buy on **Cloudflare Registrar** or **Porkbun** (avoid GoDaddy's high renewal fees).

### Step 2: MongoDB Atlas Network Access
- In **MongoDB Atlas → Network Access → Add IP Address** → select **Allow Access From Anywhere (`0.0.0.0/0`)**.

### Step 3: Deploy Backend on Railway (`api.lekhadesk.in`)
1. Push latest code to GitHub.
2. Go to [railway.com](https://railway.com) → **New Project → Deploy from GitHub repo**:
   - In Service **Settings → Source → Root Directory:** set `/backend`.
   - Railway auto-detects `backend/Dockerfile` and builds + starts the container.
3. In Service **Variables**, add:
   ```env
   MONGO_URI=mongodb+srv://...
   MONGO_DB=tly
   JWT_SECRET=<strong-32-char-random-secret>
   FRONTEND_ORIGIN=https://lekhadesk.in,https://www.lekhadesk.in
   APP_PUBLIC_URL=https://lekhadesk.in
   WA_VERIFY_TOKEN=<your-verify-token>
   WA_ACCESS_TOKEN=<permanent-meta-system-user-token>
   WA_PHONE_NUMBER_ID=<your-phone-number-id>
   WA_APP_SECRET=<your-meta-app-secret>
   WA_BOT_NUMBER=<your-bot-number>
   ```
4. In Service **Settings → Networking → Custom Domain**: add `api.lekhadesk.in` and add the 1 CNAME record Railway gives you in your domain DNS.
5. Verify `https://api.lekhadesk.in/health` returns `{"db":"connected","status":"ok"}`.

### Step 4: Deploy Frontend on Vercel (`lekhadesk.in`)
1. Go to [vercel.com](https://vercel.com) → **Add New → Project** → import your GitHub repo:
   - **Root Directory:** `frontend`
   - **Environment Variable:** `NEXT_PUBLIC_API_URL=https://api.lekhadesk.in`
2. Click **Deploy**.
3. In Vercel **Settings → Domains**: add `lekhadesk.in` (and `www.lekhadesk.in`) and add the DNS records Vercel shows you.

### Step 5: Connect Production WhatsApp Webhook
1. In **Meta Business Settings → System Users**: generate a **Permanent Access Token** (`whatsapp_business_messaging`, `whatsapp_business_management`) and update `WA_ACCESS_TOKEN` in Railway.
2. In **Meta Developer Dashboard → WhatsApp → Configuration → Webhook**:
   - Set **Callback URL** to `https://api.lekhadesk.in/webhooks/whatsapp` and click **Verify and Save**.
3. Test end-to-end on `https://lekhadesk.in`: sign up, connect WhatsApp, forward a bank PDF, review & download TallyPrime XML!

---

## 4. Ready to Generate Deployment Files?
Say the word and I'll create:
- `backend/Dockerfile`
- `backend/.dockerignore`
- `frontend/.env.example`
- Multi-origin `FRONTEND_ORIGIN` CORS support in `backend/api/server.go`
