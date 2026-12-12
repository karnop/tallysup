# TallySup — Frontend Aesthetic & UI Architecture Plan

**Philosophy:** Most leads come from physical outreach, so **80% of our design effort goes into the all-day Workspace (`/`)** where CAs actually work. The **Landing Page** stays minimal, modern, and centered around the big black English/Hindi YouTube explainer box. Every color comes from **one central theme constant** so you can re-brand the entire app in one click.

---

## 1. One-Click Theme System (Zero Hardcoded Colors)

Instead of scattering `bg-slate-900` or `bg-emerald-600` across components, we centralize all hex codes in **`frontend/src/lib/theme.ts`** and expose them as CSS variables mapped in Tailwind v4 `@theme` (`globals.css`).

```text
frontend/src/lib/theme.ts   -->   CSS variables on <html>   -->   Semantic Tailwind classes
(Single source of hexes)          (--color-brand, etc.)           (bg-brand, text-brand, bg-surface)
```

### Theme Tokens in `src/lib/theme.ts`
| Token | Role | Default Hex |
| :--- | :--- | :--- |
| `brand` | Primary buttons, active borders, focus rings | `#0F172A` |
| `brandHover` | Primary button hover | `#1E293B` |
| `brandForeground` | Text on primary buttons | `#FFFFFF` |
| `accent` | Export XML CTA, verified highlights, rule chips | `#059669` |
| `accentHover` | Accent button hover | `#047857` |
| `surfacePage` | App background canvas | `#F8FAFC` |
| `surfaceCard` | Cards, table, sidebar, modals | `#FFFFFF` |
| `surfaceMuted` | Table headers, subtle pills, input hover | `#F1F5F9` |
| `borderSubtle` | Dividers, card borders, input borders | `#E2E8F0` |
| `textPrimary` | Headings, numbers, table data | `#0F172A` |
| `textMuted` | Subtitles, metadata, labels | `#64748B` |
| `danger` | Withdrawals, balance mismatch highlights | `#DC2626` |
| `warning` | "Needs Review" status badge | `#D97706` |
| `showcaseBg` | The big black YouTube video box | `#09090B` |

**Result:** Changing `brand` or `accent` in `theme.ts` instantly re-themes the Landing Page, Login/Signup, Sidebar, Toolbar, and Export CTA in one edit.

---

## 2. Routing Behavior (Zero Friction for Logged-In CAs)

- **`/` (Root Route):**
  - **If logged in:** Renders the **Workspace** immediately (zero extra clicks).
  - **If logged out:** Renders the **Modern Landing Page** (instead of immediately bouncing visitors to a bare login box).
- **`/login` & `/signup`:** Clean centered auth cards using the exact same `theme.ts` tokens.
- **`/home` (optional preview link):** Lets a logged-in user view the Landing Page anytime if they want to show the explainer video to a client or staff member.

---

## 3. Workspace UI Architecture (Main Focus — 80% of Effort)

Right now, `src/app/page.tsx` is ~600 lines in one file. We will split it into clean, focused components while keeping the layout you already like — just tighter, calmer, and optimized for spending hours in a 200-row table:

```text
frontend/src/
├── lib/
│   ├── theme.ts                 # Single hex color constant + CSS var injector
│   ├── config.ts                # YouTube video IDs (en / hi), API_BASE
│   ├── auth.ts                  # Existing JWT + user helpers
│   └── accounting.ts            # Existing toPaise / fromPaise / formatINR / recompute
└── components/
    ├── LandingPage.tsx          # Modern minimal landing + big black EN/HI video box
    ├── Workspace.tsx            # Authenticated shell orchestrating state
    ├── Navbar.tsx               # Compact 56px top bar (Logo, "+ Upload PDF", user, Logout)
    ├── Sidebar.tsx              # Collapsible left rail: Statements Inbox + Auto-Fill Rules
    ├── UploadModal.tsx          # Clean drag-and-drop PDF + password modal (frees vertical space!)
    ├── SummaryRibbon.tsx        # Compact KPI strip + Bank Ledger + Save + Download XML
    └── TransactionTable.tsx     # Sticky-header table + Search & Bulk Assign toolbar
```

### Key Workspace Polish Improvements
1. **Reclaim Vertical Screen Space (`UploadModal` + Compact Header):**
   - Currently, the Upload Card sits permanently above the table even when you're reviewing 150 rows.
   - **Upgrade:** Show the Upload Card centered in the empty state when no statement is selected. Once a statement is open, move upload to a crisp **`+ Upload PDF`** button in the Navbar/Sidebar that opens a clean modal — giving **~200px more vertical room** for the transaction table.
2. **Collapsible Left Sidebar (`Statements Inbox` + `Auto-Fill Rules`):**
   - Keep both cards you already have, plus a 1-click collapse toggle (`«`) so CAs on 13-inch laptops can go full-width when reviewing wide narrations.
   - Show crisp metadata on each statement: filename, row count, `Needs Review` / `Exported` pill, verified `✓`, and hover delete.
3. **Spreadsheet-Grade `TransactionTable`:**
   - **Sticky header (`sticky top-0`)** inside a full-height scrollable container so column headers stay pinned while scrolling 200+ rows.
   - **Aligned Rupee Columns (`tabular-nums`):** Monospace tabular digits so decimal points line up vertically down the entire column.
   - **Quick Filter Pills:** Next to the search box, add instant filter pills: `All` | `Mismatches Only` (shown when `invalid_rows > 0`) | `Suspense Only` (lets a CA immediately see only the unmapped rows left to categorize!).
   - **Keep your existing Search + Bulk Assign + Save Auto-Fill Rule toolbar** pinned cleanly at the top of the table.
4. **Crisp Visual Hierarchy in `SummaryRibbon`:**
   - Single scannable strip: `Rows`, `Withdrawals`, `Deposits`, `Closing Balance`, and the prominent **`✓ 100% Balance Verified`** (or red mismatch count) badge.
   - Secondary row: `Bank Ledger Name`, `Educational Mode` toggle, `Save Changes` (with subtle unsaved dot), and primary `Download Tally XML` button.

---

## 4. Modern Landing Page (Minimal, 20% of Effort)

Built specifically for prospects who met you in person and visit the link on their laptop or phone:

1. **Minimal Top Bar:** `TallySup` wordmark on the left; `Sign In` + `Get Started` on the right.
2. **Tight Hero Section:**
   - Badge: `Built for Indian CAs • TallyPrime Ready`
   - Headline: **Bank Statement PDFs to TallyPrime XML in 30 Seconds.**
   - Subtext: *Upload digital statements from HDFC, IDFC, BOB, SCBL & more. Auto-verify every rupee, bulk-map ledgers, and import via `Alt + O`.*
   - Primary CTA (`Get Started Free`) + Secondary CTA (`Sign In`).
3. **The Big Black Video Showcase Box (Centerpiece):**
   - Centered, large dark/black container (`bg-showcase`, `max-w-4xl`, rounded-2xl, subtle top highlight border, generous padding).
   - **Top Bar inside the Black Box:**
     - Left: subtle label (`Watch 2-Min Demo`)
     - Right: sleek segmented toggle pill — **`English`** | **`हिन्दी (Hindi)`**
   - **16:9 Responsive YouTube Embed:** Swaps cleanly between `DEMO_VIDEOS.en` and `DEMO_VIDEOS.hi` (using `youtube-nocookie.com/embed/{id}` with clean player params).
   - **3-Step Strip Underneath:** `01 Upload PDF` → `02 Verify & Bulk-Map Ledgers` → `03 Import XML in TallyPrime`.
4. **Clean Footer:** Privacy note (*"Bank PDFs are parsed in memory and never stored"*).

---

## 5. Implementation Order (Small, Reviewable Steps)

1. **Step 1 — Theme Foundation:** Create `src/lib/theme.ts`, `src/lib/config.ts`, `src/lib/accounting.ts`, and wire CSS variables in `globals.css` + `layout.tsx`.
2. **Step 2 — Refactor & Polish Workspace (`/`):** Split `page.tsx` into `Navbar`, `Sidebar` (collapsible), `UploadModal`, `SummaryRibbon`, and `TransactionTable` (sticky headers, `tabular-nums`, `Suspense Only` / `Mismatches Only` quick pills), all using semantic theme classes.
3. **Step 3 — Landing Page + Big Black EN/HI Video Box:** Build `LandingPage.tsx`, wire `/` to show `LandingPage` when logged out and `Workspace` when logged in (plus `/home` preview route), and style `/login` & `/signup` with the same theme tokens.
4. **Step 4 — Build & Visual Check:** Run `npm run build` and verify desktop + laptop widths cleanly.

---

## 6. Quick Confirmations Before Coding
1. **YouTube Video URLs/IDs:** Do you have the English and Hindi YouTube video links ready, or should I put clean placeholder YouTube IDs in `src/lib/config.ts` that you can swap in 2 seconds?
2. **Default Brand Color:** Happy with clean **Deep Slate (`#0F172A`) + Emerald (`#059669`)** as the initial values in `theme.ts`, or do you already have a favorite brand hex color in mind?
