create extension if not exists "pgcrypto";

create table public.finance_months (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month_key text not null,
  raw_notes text not null default '',
  updated_at timestamptz not null default now(),
  unique (user_id, month_key)
);

create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month_key text not null,
  account_name text not null,
  entry_date text not null default '',
  description text not null default '',
  amount_expr text not null default '0',
  category text not null default '',
  is_refunded boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.category_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  keyword text not null,
  category text not null,
  unique (user_id, keyword)
);

create table if not exists public.user_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, key)
);

alter table public.finance_months enable row level security;
alter table public.finance_entries enable row level security;
alter table public.category_rules enable row level security;
alter table public.user_settings enable row level security;

create policy "months_owner_all" on public.finance_months
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "entries_owner_all" on public.finance_entries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "rules_owner_all" on public.category_rules
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "settings_owner_all" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);