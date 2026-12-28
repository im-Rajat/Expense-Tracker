# Expense Tracker

A **local-first, zero-build** personal expense tracker, group bill splitter (**Splitwise**), and notes parser — hosted for **₹0** on GitHub Pages with optional **Supabase Auth + Postgres Auto-Sync** across laptop and mobile.

**Live App:** [https://im-rajat.github.io/Expense-Tracker/](https://im-rajat.github.io/Expense-Tracker/)

---

## Tech Stack & Why These Choices Were Made

| Layer | Technology | Why We Chose It |
|---|---|---|
| **Frontend** | Vanilla HTML, CSS & JavaScript (no React, Vite, or `npm build`) | Instant load, zero dependency maintenance, no build failures, and works both on GitHub Pages and via double-click `file://`. |
| **Styling** | Tailwind CSS (CDN) + `css/styles.css` | Rapid dark/light mode styling and responsive mobile-first layouts without a PostCSS build pipeline. |
| **Hosting** | GitHub Pages (`main` branch `/ (root)`) | 100% free, HTTPS out of the box, auto-deploys on every `git push`. |
| **Database & Auth** | Supabase Free Tier (PostgreSQL + Auth + RLS) | 100% free (no credit card), SQL Postgres tables with **Row Level Security** (`auth.uid() = user_id`), Email/Password & Google OAuth support. |
| **Offline Storage** | Browser `localStorage` + JSON Backup/Restore | App stays 100% usable offline or when signed out — cloud sync is an enhancement, not a hard dependency. |
| **Code Organization** | Classic `<script src="js/...">` files | Split from a 4,491-line monolith into small focused files (`config`, `parser`, `app`, `cloud-sync`, `splitwise`, `init`) while keeping zero build step. |

> **Why we consolidated:** This repo replaces an older **React + Firebase** app (preserved on the `old-expense-tracker` branch) and integrates the core math from a separate **Node/Express/Prisma/PostgreSQL Splitwise** project — giving one clean, ₹0-cost app instead of maintaining three separate stacks.

---

## How It Works (Architecture & Key Decisions)

### 1. Local-First + Full Cloud Auto-Sync
- Every change writes immediately to `localStorage` so the app feels instant and works offline.
- When signed in to Supabase:
  - **Auto-Pull** runs on sign-in and page load so new months, rules, or edits from another device appear automatically.
  - **Auto-Save** runs **2 seconds after you stop editing** (debounced to keep API calls low on the free tier).
  - **Single `Sync Now` button** pulls, merges, and pushes in one click.
  - **Non-destructive Conflict Handling:** Category rules are union-merged by normalized lowercase keyword. If two devices edited the *same* month differently, a **Review Cloud Merge** modal opens with side-by-side previews, a line diff, and a *Download JSON Backup First* button instead of blindly overwriting.

| Synced Data | Supabase Table / Key |
|---|---|
| All monthly notes (every sheet) | `public.finance_months` |
| Custom category keyword rules | `public.category_rules` |
| Manual per-entry category overrides | `public.user_settings` (`category_overrides`) |
| Splitwise groups, members, expenses & settlements | `public.user_settings` (`splitwise_data`) |
| Recycle Bin, theme, output mode, column widths & active month | `public.user_settings` (`app_preferences`) |

### 2. Dual-Format Parser & Inline Math
- Notes are stored as plain text so you can paste them into Google Calendar or edit them quickly.
- **Pipe format (`|`)** is the default (`- 250 | 1 Dec | Coffee & Sandwich +`) because it stays unambiguous even when descriptions contain commas or parentheses.
- **Legacy parentheses format** (`- 250 (1 Dec, Coffee & Sandwich) +`) is still parsed automatically for backward compatibility.
- Inline math expressions like `450 + 150` and currency prefixes (`₹`, `Rs.`) are evaluated cleanly.

### 3. Smart Entry Statuses
- **Normal** — counted in expenses normally.
- **Refunded (`[Refunded]`)** — money received back; **excluded** from spend (`₹0` net) with strikethrough and emerald badge.
- **Returned (`[Returned]`)** — item returned, refund **pending**; **still counts** in spend until flipped to *Refunded*, with amber badge.
- **Credit / Top-Up (`[Credit]`)** — prepaid/food wallet load (e.g., Pluxee, ICICI Multi Wallet); **never** counted as an expense. Section totals show remaining/unlogged wallet credit automatically.

### 4. Splitwise Engine (Integer-Paisa Math)
Ported directly from pure TypeScript business logic (~250 lines of math) into `js/splitwise.js`:
- All amounts are stored as **integers in paisa** (`₹1 = 100 paisa`) to eliminate floating-point rounding errors.
- Supports **`EQUAL`** (extra paisa distributed to first participants), **`EXACT`** (validates sum equals total), and **`PERCENTAGE`** (validates 100% total using largest-remainder rounding).
- **Simplified Debts** uses a **greedy min-cash-flow algorithm** (repeatedly matching the largest debtor with the largest creditor) to minimize the number of transfers.
- **`+ Log Share`** opens a confirmation popup so you can pick *whose share* and *which account* before pushing into your monthly notes.

---

## Features Overview

### 4 Clean Workspace Tabs
1. **Expenses** *(default landing page)* — Quick Logger (with native calendar date picker, inline math, custom dropdowns & status selector), Account Filter Pills, search filter, **drag-to-resize column widths** (auto-saved + *Reset Widths*), inline editing (with status changes), and soft-delete **Recycle Bin** (restore / permanent delete / empty bin).
2. **Summary** — KPI cards (*Grand Total*, *Living & Operating*, *Investments & Savings*, *Top Category*), account & category distribution charts, and a collapsible **Auto-Category Rules & Detailed Breakdown** panel.
3. **Splitwise** — Groups, Members (removal blocked unless balance is `₹0.00`), Shared Expenses (Add, Edit, Delete, `+ Log Share` confirmation popup), Pairwise & Simplified Debts, Settlements, Summary, and **Export / Copy Ledger (.txt)**.
4. **Notes & Export** — Raw Notes editor + live Processed Report, **Standard / Google Calendar Plain-Text** toggle, **Copy Output**, and **Confirm + `↩ Undo` guards** on *Load Sample* and *Clear All / Start Fresh*.

### Mobile-First Experience (`< 768px`)
- **Slim 1-row header** with app icon (`favicon.svg`), month picker, Cloud Sync status dot, and theme toggle.
- **Fixed bottom navigation bar** (`Expenses` · `Summary` · `Splitwise` · `Notes`) for thumb-friendly switching.
- **Swipeable KPI strip & Account Filter Pills** in single horizontal rows.
- **Collapsible `+ Add Expense` button** so expenses are immediately visible on load.
- **Native 2-line expense cards** (zero horizontal table scrolling) + **bottom-sheet Edit modal**.
- **Offline Backup / Restore** tucked cleanly inside the Cloud Sync modal.

---

## Example Note Format

```text
Payments | December 2026

Primary Credit Card ⤵
- 250 | 1 Dec | Coffee & Sandwich +
- 1,200 | 2 Dec | Electricity Bill +

UPI / Digital Wallet ⤵
- 450 + 150 | 3 Dec | Groceries & Fruits
- 350 | 4 Dec | Metro Card Recharge

Food / Prepaid Wallet ⤵
- 8,800 | Monthly Food Wallet Load [Credit]
- 4,294 | 19 Dec | Grocery Shopping
```

---

## Project Structure

```text
index.html          # Lean HTML layout, responsive shell & modals (zero build step)
favicon.svg         # Indigo rounded-square ₹ app icon & favicon
css/
  styles.css        # Custom scrollbar, tabs, column-resizer & mobile helpers
js/
  config.js         # App state defaults & sample month data
  parser.js         # Math eval, pipe/legacy parser, categorizer & formatter
  app.js            # Tabs, Quick Logger, Entries, Mobile Cards/Edit, Recycle Bin, Months & Accounts
  cloud-sync.js     # Supabase Auth, Auto-Sync & non-destructive conflict merge
  splitwise.js      # Splitwise integer-paisa engine, UI, column resizer & delete-month modal
  init.js           # App startup & initialization
sql/
  schema.sql        # Supabase Postgres schema & RLS policies (includes user_settings)
README.md           # Documentation & setup guide
```

> **Branch Note:** The legacy React + Firebase app is preserved on the `old-expense-tracker` branch.

---

## Complete Setup Guide (100% Free Tier)

### 1. Create a Free Supabase Project
1. Go to [supabase.com](https://supabase.com) → **New Project** (Free plan, e.g., `South Asia (Mumbai)` region).
2. Under **Data access**, keep **Enable Data API** checked (and enable **Grant API access** & **Enable RLS** automatically).
3. Save your database password safely (it never goes in frontend code).

### 2. Run the Database Schema
1. Open **SQL Editor → New query** in Supabase.
2. Paste the full contents of [`sql/schema.sql`](sql/schema.sql) and click **Run**.
3. Verify `finance_months`, `finance_entries`, `category_rules`, and `user_settings` appear in **Table Editor** with RLS enabled.

### 3. Configure Public Keys in `js/cloud-sync.js`
In **Supabase → Project Settings → API Keys** and **Data API**, copy your **Project URL** and **Publishable key** (`sb_publishable_...` / `anon` key) into `js/cloud-sync.js`:
```js
const SUPABASE_URL = 'https://<your-project>.supabase.co'; // no /rest/v1/ suffix!
const SUPABASE_ANON_KEY = 'sb_publishable_...';
```

> **Why is this safe on GitHub?** The `publishable` / `anon` key is designed to be public in browsers — real security comes from **RLS (`auth.uid() = user_id`)**. **NEVER** put your `sb_secret_` / `service_role` key, database password, or Google Client Secret in frontend code or Git!

### 4. Configure Auth URLs & Email Rate Limit Tip
- **Authentication → URL Configuration**: set **Site URL** and add to **Redirect URLs**:
  ```
  https://im-rajat.github.io/Expense-Tracker/
  ```
- **Email rate limit exceeded?** Supabase Free Tier limits built-in confirmation emails (~2/hour). Either:
  - Disable **Confirm email** under **Authentication → Sign In / Providers → Email**, OR
  - Add your user directly under **Authentication → Users → Add user** (*Auto Confirm User*) and then use **Sign In**.
- **Personal app lock-down:** After creating your account, you can turn off **Allow new users to sign up** under **Authentication → Sign In / Providers**.

### 5. Optional: Enable Google Sign-In / Sign-Up (OAuth)
1. **Google Cloud Console** ([console.cloud.google.com](https://console.cloud.google.com)):
   - Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
   - If prompted to **Configure consent screen**:
     - App name: `Expense Tracker`
     - User support email & contact email: your Gmail
     - Audience: **External** → Create
     - While in **Testing** mode, add your Gmail under **Audience → Test users** (or click **Publish App** later).
   - Create **OAuth client ID** → Application type: **Web application**.
   - Add **Authorized redirect URI**:
     ```
     https://<your-project-ref>.supabase.co/auth/v1/callback
     ```
   - Copy the **Client ID** and **Client Secret**.
2. **Supabase Dashboard**:
   - **Authentication → Sign In / Providers → Google** → toggle **ON** → paste **Client ID** & **Client Secret** → **Save**.

### 6. Deploy on GitHub Pages
- GitHub repo → **Settings → Pages** → **Source:** *Deploy from a branch* → **Branch:** `main` → **Folder:** `/ (root)` → **Save**.
- Live URL: `https://im-rajat.github.io/Expense-Tracker/`

---

## Testing Locally (Desktop & Mobile)

- **Quick desktop/mobile preview:** Open `index.html` in Chrome/Edge → press **`F12`** → **`Ctrl+Shift+M`** (Device Toolbar) → select *iPhone 14 Pro* or *Pixel 7*.
- **Test on a real phone (same Wi-Fi):** Run `python -m http.server 8000` inside this folder and open `http://<your-PC-IP>:8000` on your phone.
- **Note:** Supabase Free Tier pauses inactive projects after ~7 days (no data is lost — click **Restore project** in Supabase). Keep occasional offline copies via **Export JSON**.

---

## Author

Built by **Rajat Kumar** — [GitHub](https://github.com/im-Rajat/) · [LinkedIn](https://www.linkedin.com/in/imRajat/)
