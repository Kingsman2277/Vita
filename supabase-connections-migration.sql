-- Connections: which outside services each person links to Vita.
--
-- Vita started out wired to one setup (CIBC alert emails, When I Work notes).
-- This makes the source of each kind of data a per-user choice:
--   bank  purchases, deposits and balances (alert emails, CSV import, …)
--   pay   how paydays are spotted (e.g. a word in bank deposits)
--   work  shift notes and reimbursements (When I Work, other apps, CSV)
-- The list of providers lives in src/lib/connectors.js; this table only holds
-- what each person turned on and their settings for it.

create table if not exists connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  provider text not null check (provider ~ '^[a-z0-9_]+$'),
  category text not null check (category in ('bank', 'pay', 'work')),
  settings jsonb not null default '{}'::jsonb,
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, provider)
);

alter table connections enable row level security;
drop policy if exists "own connections" on connections;
create policy "own connections" on connections for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Any provider can now write transactions. Sources stay short lowercase ids
-- (cibc_email, manual, stripe, csv_import, …) so they can be grouped on.
alter table money_transactions drop constraint if exists money_transactions_source_check;
alter table money_transactions add constraint money_transactions_source_check
  check (source ~ '^[a-z0-9_]+$');

-- Carry over what people already set up.
insert into connections (user_id, provider, category, last_sync_at)
  select user_id, 'cibc', 'bank', last_used_at from ingest_tokens
  on conflict (user_id, provider) do nothing;
insert into connections (user_id, provider, category)
  select distinct user_id, 'wheniwork', 'work' from work_claims
  on conflict (user_id, provider) do nothing;
insert into connections (user_id, provider, category, settings)
  select distinct user_id, 'deposit_pay', 'pay', '{"keywords": ["payroll"]}'::jsonb
  from money_transactions where category = 'pay'
  on conflict (user_id, provider) do nothing;
