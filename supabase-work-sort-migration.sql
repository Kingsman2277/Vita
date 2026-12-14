-- Sort tab: personal vs work, and paying work spending back.
--
-- expenses.is_recurring stays the "work" flag (the app already treats it
-- that way). Two new columns:
--   sorted_at      when you decided personal or work; null = still to sort.
--                  Defaults to now(), so anything you type in yourself counts
--                  as sorted. Bulk imports set it to null so they show up in
--                  the Sort deck.
--   reimbursed_on  the day work money came back to you (null = not yet).
--
-- work_claims holds the reimbursements you noted in When I Work (pasted or
-- imported), so Vita can match them to what you paid and to your paydays.

alter table expenses add column if not exists sorted_at timestamptz default now();
alter table expenses add column if not exists reimbursed_on date;

create table if not exists work_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  claimed_on date not null,
  amount numeric not null check (amount > 0),
  description text,
  source text not null default 'wheniwork',
  created_at timestamptz not null default now()
);
create index if not exists work_claims_user_date_idx on work_claims (user_id, claimed_on desc);

alter table work_claims enable row level security;
drop policy if exists "own work_claims" on work_claims;
create policy "own work_claims" on work_claims for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Pay deposits in the money hub carry category 'pay' so the app can find them.
update money_transactions set category = 'pay'
where category is null and direction = 'in' and merchant ilike 'payroll%';
