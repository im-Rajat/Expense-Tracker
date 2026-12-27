# Expense Tracker

A **local-first, zero-build** personal expense tracker, group bill splitter (**Splitwise**), and notes parser built as a single `index.html` file — with optional **Supabase Auth + Postgres Auto-Sync** across laptop and mobile.

**Live App:** [https://im-rajat.github.io/Expense-Tracker/](https://im-rajat.github.io/Expense-Tracker/)

---

## Features

### 4 Clean Workspace Tabs
1. **Expenses** *(default landing page)*
   - **Quick Logger** with a native calendar date picker, custom account & category dropdowns, inline math (`450 + 150`), and **Status** selector.
   - **Editable Entries Table** with **Account Filter Pills**, search filter, **drag-to-resize column widths** (auto-saved with one-click *Reset Widths*), and inline row editing (including status changes).
   - **Recycle Bin** — soft-delete entries, restore back to their original month & account, permanently delete, or empty bin.
2. **Summary**
   - KPI cards (*Grand Total*, *Living & Operating*, *Investments & Savings*, *Top Category*), account & category distribution charts.
   - Collapsible **Auto-Category Rules & Detailed Breakdown** panel for keyword-based categorization.
3. **Splitwise** *(built-in group expense splitter)*
   - Create, rename, switch, and delete groups (e.g., *Goa Trip*, *Flatmates*).
   - **Members** management (members can only be removed when their balance is `₹0.00`).
   - **Shared Expenses** with exact **integer-paisa math** supporting `EQUAL`, `EXACT`, and `PERCENTAGE` splits, categories, **Edit**, **Delete**, and a confirmation popup for **`+ Log Share`** (choose whose share & which account to add to your monthly notes).
   - **Balances & Settle** — net balance per member, pairwise balances, **Simplified Debts** (greedy min-cash-flow showing transfer count saved), settlement recording, and **Export / Copy Text Ledger**.
4. **Notes & Export**
   - Side-by-side **Raw Notes** editor and live **Processed Report** with **Standard** / **Google Calendar Plain-Text** toggle and one-click **Copy Output**.
   - **Confirm + `↩ Undo` guard** on *Load Sample* and *Clear All / Start Fresh*.

### Smart Entry Statuses
- **Normal** — counted in expenses as usual.
- **Refunded (`[Refunded]`)** — money received back; excluded from totals (`₹0` net) with strikethrough and emerald badge.
- **Returned (`[Returned]`)** — item sent back, refund **pending**; still counts in spend until flipped to *Refunded*, with amber badge.
- **Credit / Top-Up (`[Credit]`)** — prepaid/food wallet load (e.g., Pluxee, ICICI Multi Wallet); **never** counted as an expense. Section totals show remaining/unlogged wallet credit automatically.

---

## Full Cloud Auto-Sync (Supabase Free Tier)

Cloud Sync is optional — when signed out or unconfigured, everything runs offline via `localStorage` + **JSON Backup / Restore**.

When signed in via the **Cloud Sync** button:
- **Single `Sync Now` button** — pulls, merges, and pushes in one click.
- **Auto-Pull on sign-in / app load** and **Auto-Save on edit** (2s debounce).
- **Non-destructive conflict safety** — union-merges category rules & prompts with a **Review Cloud Merge** modal (side-by-side preview, line diff, and JSON backup download) if two devices edited the same month differently.
- **Everything syncs across devices:**

| Data | Supabase Table / Key |
|---|---|
| All monthly notes | `public.finance_months` |
| Custom category rules | `public.category_rules` |
| Manual category overrides | `public.user_settings` (`category_overrides`) |
| Splitwise groups, expenses & settlements | `public.user_settings` (`splitwise_data`) |
| Recycle Bin, theme, output mode, column widths & active month | `public.user_settings` (`app_preferences`) |

All tables enforce **Row Level Security (`auth.uid() = user_id`)**.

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

> Both the pipe format (`- ₹250 | 1 Dec | Coffee & Sandwich +`) and legacy parentheses format (`- 250 (1 Dec, Coffee & Sandwich) +`) work automatically. `₹` / `Rs.` symbols in amounts are supported.

---

## Project Structure

```text
index.html          # Lean HTML layout & modals (zero build step)
css/
  styles.css        # Custom scrollbar, tabs & column-resizer styles
js/
  config.js         # App state defaults & sample month data
  parser.js         # Math eval, pipe/legacy parser, categorizer & formatter
  app.js            # Tabs, Quick Logger, Entries, Recycle Bin, Months & Accounts
  cloud-sync.js     # Supabase Auth, Auto-Sync & non-destructive merge
  splitwise.js      # Splitwise integer-paisa engine, UI & column resizer
  init.js           # App startup & initialization
sql/schema.sql      # Supabase Postgres schema & RLS policies (includes user_settings)
README.md           # Documentation & setup guide
```

> **Branch Note:** The legacy React + Firebase version is preserved on the `old-expense-tracker` branch.

---

## Self-Hosting Setup

1. **Create a free Supabase project** at [supabase.com](https://supabase.com).
2. **Run the schema**: Open **SQL Editor → New query**, paste [`sql/schema.sql`](sql/schema.sql), and click **Run**.
3. **Add your public keys** in `index.html`:
   ```js
   const SUPABASE_URL = 'https://<your-project>.supabase.co';
   const SUPABASE_ANON_KEY = '<your-publishable-or-anon-key>';
   ```
   > Only use your **Publishable (`sb_publishable_...`) / `anon`** key in frontend code — never expose your `secret` / `service_role` key or database password.
4. **Configure Auth URLs**: In **Supabase → Authentication → URL Configuration**, add your live site URL to **Site URL** and **Redirect URLs**.
5. **Deploy**: Enable **GitHub Pages** (`Settings → Pages → Deploy from a branch → main / (root)`) or host on Cloudflare Pages.

### Free-Tier Tips
- Supabase Free Tier limits built-in confirmation emails (~2/hour). For personal apps, you can turn off **Confirm email** or add your user directly under **Authentication → Users → Add user** (*Auto Confirm User*).
- Once your personal account is created, consider turning off **Allow new users to sign up** under **Authentication → Sign In / Providers**.
- Periodically use the in-app **Backup (JSON)** button to keep an offline copy of your data.

---

## Author

Built by **Rajat Kumar** — [GitHub](https://github.com/im-Rajat/) · [LinkedIn](https://www.linkedin.com/in/imRajat/)
