# FinanceNotes

Local-first personal finance notes parser with optional Supabase Auth + Postgres sync.

## Setup
1. Run `sql/schema.sql` in Supabase SQL Editor.
2. Enable Email/Password or Google Auth in Supabase and add your live static URL to Redirect URLs.
3. Replace `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `index.html`.
4. Deploy `index.html` via GitHub Pages or Cloudflare Pages/Workers.
