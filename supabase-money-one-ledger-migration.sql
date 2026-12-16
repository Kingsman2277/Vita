-- One ledger: money_transactions is everything that moved through your
-- accounts; expenses is the day-to-day spending slice of it. The two stay
-- in step on their own:
--   * a bank purchase (CIBC alert, statement) in a spending category gets a
--     matching expense, or is linked to one you already logged;
--   * an expense you log gets a matching ledger row on the account you paid
--     with (debit by default), so balances and Money Hub include it;
--   * when the bank later reports a purchase you logged yourself, the two
--     merge into the bank's row instead of counting twice.

alter table expenses
  add column if not exists tx_id uuid unique references money_transactions(id) on delete cascade,
  add column if not exists paid_with text not null default 'debit'
    check (paid_with in ('debit', 'visa', 'cash'));

create or replace function public.money_is_spending(p_category text)
returns boolean language sql immutable as $$
  select p_category in ('groceries', 'eating_out', 'transport', 'shopping', 'pet', 'other')
$$;

create or replace function public.money_local_day(p_ts timestamptz)
returns date language sql immutable as $$
  select (p_ts at time zone 'America/Toronto')::date
$$;

-- Bank side → expenses.
create or replace function public.money_tx_sync_expense()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_day date := money_local_day(new.occurred_at);
  v_manual uuid;
  v_exp uuid;
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if new.source = 'manual_expense' then return null; end if;   -- made from an expense; already linked

  if tg_op = 'INSERT' then
    if new.direction <> 'out' or not money_is_spending(new.category) or v_day < date '2026-12-01' then
      return null;
    end if;

    -- A purchase you logged yourself, now reported by the bank: merge.
    select t.id into v_manual
    from money_transactions t
    where t.user_id = new.user_id and t.source = 'manual_expense' and t.direction = 'out'
      and t.amount = new.amount and abs(money_local_day(t.occurred_at) - v_day) <= 3
    order by abs(money_local_day(t.occurred_at) - v_day), t.created_at
    limit 1;
    if v_manual is not null then
      update expenses
      set tx_id = new.id,
          paid_with = coalesce((select case kind when 'credit_card' then 'visa' else 'debit' end
                                from money_accounts where id = new.account_id), paid_with)
      where tx_id = v_manual;
      delete from money_transactions where id = v_manual;
      return null;
    end if;

    -- An expense logged before this feed existed, not linked yet.
    select e.id into v_exp
    from expenses e
    where e.user_id = new.user_id and e.tx_id is null
      and e.amount = new.amount and abs(e.date - v_day) <= 2
    order by abs(e.date - v_day), e.created_at
    limit 1;
    if v_exp is not null then
      update expenses set tx_id = new.id where id = v_exp;
      return null;
    end if;

    insert into expenses (user_id, amount, category, note, date, is_recurring, paid_with, tx_id)
    values (new.user_id, new.amount, new.category, new.merchant, v_day, new.business is not null,
            coalesce((select case kind when 'credit_card' then 'visa' else 'debit' end
                      from money_accounts where id = new.account_id), 'debit'),
            new.id);
    return null;
  end if;

  -- UPDATE: recategorised in Money Hub.
  if new.direction = 'out' and money_is_spending(new.category) and v_day >= date '2026-12-01' then
    update expenses set category = new.category, amount = new.amount, date = v_day
    where tx_id = new.id
      and (category, amount, date) is distinct from (new.category, new.amount, v_day);
    if not found and not exists (select 1 from expenses where tx_id = new.id) then
      insert into expenses (user_id, amount, category, note, date, is_recurring, tx_id)
      values (new.user_id, new.amount, new.category, new.merchant, v_day, new.business is not null, new.id);
    end if;
  else
    -- No longer day-to-day spending (a bill, a transfer, cash): off Expenses.
    delete from expenses where tx_id = new.id;
  end if;
  return null;
end $$;

drop trigger if exists money_tx_sync_expense on money_transactions;
create trigger money_tx_sync_expense
  after insert or update of category, amount, occurred_at, direction on money_transactions
  for each row execute function money_tx_sync_expense();

-- Expense side → ledger.
create or replace function public.expense_sync_tx()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_tx uuid;
  v_src text;
  v_account uuid;
  v_at timestamptz;
begin
  if pg_trigger_depth() > 1 then return null; end if;

  if tg_op = 'DELETE' then
    -- Only rows Vita made for you go with it; the bank's record stays.
    delete from money_transactions where id = old.tx_id and source = 'manual_expense';
    return null;
  end if;

  v_account := case new.paid_with
    when 'visa' then (select id from money_accounts where user_id = new.user_id and kind = 'credit_card' order by created_at limit 1)
    when 'debit' then (select id from money_accounts where user_id = new.user_id and kind = 'chequing' order by created_at limit 1)
    else null end;
  v_at := (new.date + time '12:00') at time zone 'America/Toronto';

  if tg_op = 'INSERT' then
    if new.tx_id is not null or new.date < date '2026-12-01' then return null; end if;

    -- Already reported by the bank: link instead of adding it twice.
    select t.id into v_tx
    from money_transactions t
    where t.user_id = new.user_id and t.direction = 'out' and t.amount = new.amount
      and abs(money_local_day(t.occurred_at) - new.date) <= 3
      and not exists (select 1 from expenses e where e.tx_id = t.id)
    order by abs(money_local_day(t.occurred_at) - new.date)
    limit 1;

    if v_tx is null then
      insert into money_transactions (user_id, account_id, amount, direction, merchant, category,
                                      occurred_at, source, source_ref, business, auto_sorted, owed_checked)
      values (new.user_id, v_account, new.amount, 'out', coalesce(new.note, initcap(replace(new.category, '_', ' '))),
              new.category, v_at, 'manual_expense', 'expense:' || new.id, null, 'rule', true)
      returning id into v_tx;
    end if;
    update expenses set tx_id = v_tx where id = new.id;
    return null;
  end if;

  -- UPDATE: keep a row Vita made in step; for a bank row only the category.
  if new.tx_id is null then return null; end if;
  select source into v_src from money_transactions where id = new.tx_id;
  if v_src = 'manual_expense' then
    update money_transactions
    set amount = new.amount, category = new.category, account_id = v_account, occurred_at = v_at,
        merchant = coalesce(new.note, merchant)
    where id = new.tx_id;
  elsif new.category is distinct from old.category then
    update money_transactions set category = new.category, auto_sorted = null where id = new.tx_id;
  end if;
  return null;
end $$;

drop trigger if exists expense_sync_tx on expenses;
create trigger expense_sync_tx
  after insert or update of amount, category, date, note, paid_with or delete on expenses
  for each row execute function expense_sync_tx();
