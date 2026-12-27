# FinanceNotes

A **local-first, zero-build** personal finance notes parser and expense tracker built as a single `index.html` file — with optional **Supabase Auth + Postgres Cloud Sync**.

Type plain-text monthly expense notes (with inline math like `450 + 150`), and FinanceNotes automatically parses, totals, categorizes, and visualizes everything in real time.

**Live App:** [https://im-rajat.github.io/Expense-Tracker/](https://im-rajat.github.io/Expense-Tracker/)

---

## Features

- **Single-File & Zero Build Step** — Open `index.html` directly in a browser or host it for free on GitHub Pages / Cloudflare Pages.
- **Live Raw Notes Parser** — Paste or type expense notes per account (Cards, UPI, Cash, Bank, etc.) with inline math expressions, dates, descriptions, and refunded items.
- **4 Organized Tabs**
  1. **Raw Notes & Report** — Side-by-side raw editor and auto-formatted summary report.
  2. **Quick Logger & Entries** — Form-based quick entry logger and editable structured table.
  3. **Category Rules & Breakdown** — Keyword-based auto-categorization rules and category totals.
  4. **Visual Summary** — Clean breakdown and KPI overview (Grand Total, Net Total excl. CC Bill Payments, Investments & Savings, Living/Operating Spend).
- **Multi-Month Sheets & Custom Accounts** — Manage unlimited custom accounts/wallets and switch between monthly sheets.
- **Export-Ready Output** — Toggle between **Standard** and **Google Calendar Plain-Text** output with one-click **Copy Output**.
- **Offline-First & Private** — Works completely offline via `localStorage`, plus **JSON Backup / Restore** and **Share Standalone HTML**.
- **Dark Mode** — Built-in light/dark theme toggle.

---

## Optional Cloud Sync (Supabase Free Tier)

Cloud Sync is completely optional — when signed out or unconfigured, the app continues working offline with `localStorage`.

When connected via the **Cloud Sync** button in the top bar:
- **Email/Password Auth** — Sign Up, Sign In, and Sign Out.
- **Non-Destructive Merge Sync**
  - **Category Rules (`category_rules`)**: Union merge by normalized lowercase keyword so local rules are never wiped. Conflicts prompt you to choose **Local** or **Cloud** (with *Keep All Local* / *Use All Cloud* shortcuts).
  - **Monthly Notes (`finance_months`)**: Compares `updated_at` and local unsaved edits. When conflicts exist, opens a **Review Cloud Merge** modal with side-by-side previews, a line diff, and a **Download JSON Backup First** button instead of blindly overwriting.
- **Row Level Security (RLS)** — All tables enforce `auth.uid() = user_id`, so each user can only access their own data.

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
```

> Both the pipe format (`- ₹250 | 1 Dec | Coffee & Sandwich +`) and legacy parentheses format (`- 250 (1 Dec, Coffee & Sandwich) +`) are supported automatically. `₹` / `Rs.` symbols in amounts are handled automatically.

---

## Project Structure

```text
index.html        # Complete standalone FinanceNotes app (UI + parser + Supabase sync)
sql/schema.sql    # Supabase Postgres schema & RLS policies
README.md         # Documentation & setup guide
```

> **Branch Note:** The legacy React + Firebase version of `Expense-Tracker` is archived on the `old-expense-tracker` branch.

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
- Supabase Free Tier limits built-in confirmation emails (~2/hour). For personal apps, you can either disable **Confirm email** or add your user directly under **Authentication → Users → Add user** (*Auto Confirm User*).
- Once your personal account is created, consider turning off **Allow new users to sign up** under **Authentication → Sign In / Providers**.
- Periodically use the in-app **Backup (JSON)** button to keep an offline copy of your data.
