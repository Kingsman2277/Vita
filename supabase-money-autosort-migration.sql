-- Money Hub auto-sorting: every transaction gets a category and, when it
-- belongs to one, a business, as it is saved (bank alerts and manual entries
-- alike). Rules come from three places, most specific first:
--   learned  : what the user picked when they edited a transaction
--   history  : the user's own categorized expenses and recurring bills
--   keyword  : shared starter list (user_id is null), shown as a guess
-- Rows sorted by a keyword, by the fallback, or by a merchant that is
-- sometimes business and sometimes personal are marked auto_sorted = 'guess'
-- so the app can ask the user to check them. Saving a row from the app sets
-- auto_sorted to null, and that choice is learned for next time.

-- 1. Columns and rules table --------------------------------------------------

alter table public.money_transactions
  add column if not exists auto_sorted text check (auto_sorted in ('rule', 'guess'));

create table if not exists public.money_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  merchant_key text not null,
  category text not null,
  business text,
  business_mixed boolean not null default false,
  source text not null check (source in ('learned', 'history', 'keyword')),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (user_id, merchant_key)
);

alter table public.money_rules enable row level security;

drop policy if exists "money_rules read" on public.money_rules;
create policy "money_rules read" on public.money_rules
  for select using (user_id = auth.uid() or user_id is null);
drop policy if exists "money_rules write own" on public.money_rules;
create policy "money_rules write own" on public.money_rules
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 2. Merchant key: "MCDONALD'S #4521 VAUGHAN" -> "mcdonalds" -----------------

create or replace function public.money_merchant_key(m text)
returns text language sql immutable as $$
  select nullif(trim(regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(coalesce(m, '')), '[''’]', '', 'g'),
        '\(.*?\)|—.*$', ' ', 'g'),
      '[^a-z]+', ' ', 'g'),
    '\m(com|ca|www|inc|ltd|the|bill|store|on|toronto|vaughan|woodbridge|mississauga|ottawa|trenton|uptown)\M', ' ', 'g')), '')
$$;

-- Collapse the spaces left behind.
create or replace function public.money_key(m text)
returns text language sql immutable as $$
  select nullif(regexp_replace(coalesce(public.money_merchant_key(m), ''), '\s+', ' ', 'g'), '')
$$;

-- 3. Sorting one transaction ---------------------------------------------------

create or replace function public.money_autosort(
  p_user uuid, p_merchant text, p_direction text, p_subject text,
  out category text, out business text, out auto_sorted text
) language plpgsql stable security definer set search_path = public as $$
declare
  k text := public.money_key(p_merchant);
  v_cat text; v_bus text; v_mixed boolean; v_src text;
  hit boolean := false;
  txt text := coalesce(p_subject, '') || ' ' || coalesce(p_merchant, '');
begin
  if k is not null then
    select r.category, r.business, r.business_mixed, r.source
      into v_cat, v_bus, v_mixed, v_src
    from public.money_rules r
    where (r.user_id = p_user or r.user_id is null)
      and (r.merchant_key = k or k like r.merchant_key || ' %' or r.merchant_key like k || ' %')
    order by (r.merchant_key = k) desc,
             (k like r.merchant_key || ' %') desc,
             length(r.merchant_key) desc,
             (r.user_id is not null) desc
    limit 1;
    hit := found;
  end if;

  if hit then
    category := v_cat;
    -- Money coming back from a shop is a refund, not spending.
    if p_direction = 'in' and v_cat not in ('pay', 'refund', 'transfer_in', 'other') then category := 'refund'; end if;
    if p_direction = 'out' and v_cat in ('pay', 'refund', 'transfer_in') then category := 'other'; end if;
    business := case when v_mixed then null else v_bus end;
    auto_sorted := case when v_src = 'keyword' or v_mixed or category <> v_cat then 'guess' else 'rule' end;
  else
    if p_direction = 'in' then
      category := case
        when txt ~* '(payroll|pay ?roll|salary|direct deposit)' then 'pay'
        when txt ~* '(transfer|sent you|autodeposit)' then 'transfer_in'
        when txt ~* 'refund' then 'refund'
        else 'other' end;
    else
      category := 'other';
    end if;
    business := null;
    auto_sorted := 'guess';
  end if;
end $$;

-- 4. Learning from the user's own edits ----------------------------------------

create or replace function public.money_learn(
  p_user uuid, p_merchant text, p_direction text, p_category text, p_business text
) returns void language plpgsql security definer set search_path = public as $$
declare
  k text := public.money_key(p_merchant);
  ex public.money_rules%rowtype;
begin
  if k is null or p_category is null then return; end if;
  select * into ex from public.money_rules where user_id = p_user and merchant_key = k;
  if not found then
    insert into public.money_rules (user_id, merchant_key, category, business, source)
    values (p_user, k, p_category, p_business, 'learned');
    return;
  end if;
  update public.money_rules set
    -- A refund or payment coming in doesn't change what the shop is.
    category = case when p_direction = 'in' and p_category in ('refund', 'other') then ex.category else p_category end,
    business_mixed = ex.business_mixed or ex.business is distinct from p_business,
    business = p_business,
    source = 'learned',
    updated_at = now()
  where id = ex.id;
end $$;

-- 5. Triggers -----------------------------------------------------------------

create or replace function public.money_tx_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if new.category is null then
    s := public.money_autosort(new.user_id, new.merchant, new.direction, new.subject);
    new.category := s.category;
    if new.business is null then new.business := s.business; end if;
    new.auto_sorted := s.auto_sorted;
  end if;
  return new;
end $$;

create or replace function public.money_tx_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- A manual entry where the user chose the category teaches a rule.
  if new.auto_sorted is null and new.source = 'manual' and new.category is not null then
    perform public.money_learn(new.user_id, new.merchant, new.direction, new.category, new.business);
  end if;
  return null;
end $$;

create or replace function public.money_tx_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- The app saves with auto_sorted = null: that's the user confirming or
  -- correcting. Updates that leave auto_sorted set (backfills) teach nothing.
  if new.auto_sorted is null
     and (old.auto_sorted is not null
          or new.category is distinct from old.category
          or new.business is distinct from old.business
          or new.merchant is distinct from old.merchant) then
    perform public.money_learn(new.user_id, new.merchant, new.direction, new.category, new.business);
  end if;
  return new;
end $$;

drop trigger if exists money_tx_autosort on public.money_transactions;
create trigger money_tx_autosort before insert on public.money_transactions
  for each row execute function public.money_tx_before_insert();
drop trigger if exists money_tx_learn_insert on public.money_transactions;
create trigger money_tx_learn_insert after insert on public.money_transactions
  for each row execute function public.money_tx_after_insert();
drop trigger if exists money_tx_learn_update on public.money_transactions;
create trigger money_tx_learn_update before update on public.money_transactions
  for each row execute function public.money_tx_before_update();

-- 6. Shared starter keywords (a guess until the user confirms) ---------------

insert into public.money_rules (user_id, merchant_key, category, source)
select null, k, c, 'keyword' from (values
  ('mcdonalds','eating_out'),('mc donalds','eating_out'),('tim hortons','eating_out'),('tims','eating_out'),
  ('starbucks','eating_out'),('popeyes','eating_out'),('kfc','eating_out'),('subway','eating_out'),
  ('pizza','eating_out'),('pizza pizza','eating_out'),('pizza nova','eating_out'),('dominos','eating_out'),
  ('wendys','eating_out'),('burger king','eating_out'),('harveys','eating_out'),('a w','eating_out'),
  ('chipotle','eating_out'),('osmows','eating_out'),('mary browns','eating_out'),('dairy queen','eating_out'),
  ('booster juice','eating_out'),('country style','eating_out'),('uber eats','eating_out'),('doordash','eating_out'),
  ('skip the dishes','eating_out'),('skipthedishes','eating_out'),('sushi','eating_out'),('pho','eating_out'),
  ('shawarma','eating_out'),('cafe','eating_out'),('coffee','eating_out'),('restaurant','eating_out'),
  ('costco','groceries'),('walmart','groceries'),('wal mart','groceries'),('metro','groceries'),
  ('no frills','groceries'),('loblaws','groceries'),('food basics','groceries'),('freshco','groceries'),
  ('sobeys','groceries'),('t t supermarket','groceries'),('longos','groceries'),('farm boy','groceries'),
  ('fortinos','groceries'),('real canadian superstore','groceries'),('mapletri','groceries'),('price war','groceries'),
  ('amazon','shopping'),('amzn','shopping'),('amzn mktp','shopping'),('best buy','shopping'),('winners','shopping'),
  ('marshalls','shopping'),('homesense','shopping'),('canadian tire','shopping'),('home depot','shopping'),
  ('ikea','shopping'),('dollarama','shopping'),('dollar tree','shopping'),('michaels','shopping'),
  ('staples','shopping'),('lululemon','shopping'),('lcbo','shopping'),('beer store','shopping'),
  ('cineplex','shopping'),('famous players','shopping'),('shoppers drug mart','shopping'),('pandora','shopping'),
  ('uber','transport'),('lyft','transport'),('presto','transport'),('go transit','transport'),('esso','transport'),
  ('shell','transport'),('petro canada','transport'),('pioneer','transport'),('circle k','transport'),
  ('ultramar','transport'),('chargepoint','transport'),('flo','transport'),('hypercharge','transport'),
  ('tesla','transport'),('impark','transport'),('green p','transport'),('toronto parking','transport'),
  ('toronto parking authority','transport'),('indigo','transport'),('precise parklink','transport'),
  ('parking','transport'),('etr','transport'),('u haul','transport'),('enterprise','transport'),('honk','transport'),
  ('apple','subscription'),('netflix','subscription'),('spotify','subscription'),('youtube','subscription'),
  ('google','subscription'),('google workspace','subscription'),('adobe','subscription'),('anthropic','subscription'),
  ('claude','subscription'),('openai','subscription'),('wispr','subscription'),('todoist','subscription'),
  ('supabase','subscription'),('disney','subscription'),('crave','subscription'),('uber one','subscription'),
  ('rent','housing'),('hydro','housing'),('enbridge','housing'),('rogers','housing'),('bell','housing'),
  ('pet','pet'),('petsmart','pet'),('pet valu','pet'),('rens pets','pet'),
  ('tfsa','savings'),('wealthsimple','savings'),('questrade','savings'),
  ('cibc dividend visa','card_payment'),('triangle mastercard','card_payment'),('mastercard payment','card_payment'),
  ('visa payment','card_payment'),('payment thank you','card_payment'),
  ('payroll','pay')
) as v(k, c)
on conflict (user_id, merchant_key) do nothing;

-- 7. Seed each user's rules from their own history ------------------------------

create or replace function public.money_seed_history(p_user uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with src as (
    select public.money_key(note) k, category, note ~* '\(work' as work
    from public.expenses where user_id = p_user and note is not null and category is not null
    union all
    select public.money_key(name), category, false
    from public.recurring_expenses where user_id = p_user and category is not null
  ),
  modes as (
    select k,
      mode() within group (order by category) cat,
      bool_or(work) any_work
    from src where k is not null group by k
  ),
  picked as (
    select m.k, m.cat,
      case when m.k ~ '(photoboothto|snappic|robot booth)' then 'PhotoboothTO' end as bus,
      (m.any_work and not m.k ~ '(photoboothto|snappic|robot booth)') as mixed
    from modes m
    -- A vague "other" from history shouldn't beat a clear starter keyword.
    where not (m.cat = 'other' and exists (
      select 1 from public.money_rules g where g.user_id is null and g.merchant_key = m.k))
  )
  insert into public.money_rules (user_id, merchant_key, category, business, business_mixed, source)
  select p_user, k, cat, bus, mixed, 'history' from picked
  on conflict (user_id, merchant_key) do update
    set category = excluded.category, business = excluded.business,
        business_mixed = excluded.business_mixed, updated_at = now()
    where public.money_rules.source = 'history';
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.money_seed_history(uuid) from public, anon, authenticated;
revoke all on function public.money_learn(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.money_autosort(uuid, text, text, text) from public, anon, authenticated;
