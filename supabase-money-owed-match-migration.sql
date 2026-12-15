-- Money Hub: match money coming in to money owed to you.
--
-- When an incoming payment might settle something in money_owed, the app asks
-- once ("is this PhotoboothTO's $307?"). The answer is stored here:
--   money_transactions.owed_id      the debt it paid (null if none)
--   money_transactions.owed_checked true once answered, so it is never asked again
--   money_owed.paid_amount          paid so far; what is left = amount - paid_amount
-- Part payments keep the debt open with less left. "Paid in full, we agreed on
-- less" closes it and notes the original amount.

alter table money_transactions
  add column if not exists owed_id uuid references money_owed(id) on delete set null,
  add column if not exists owed_checked boolean not null default false;

alter table money_owed
  add column if not exists paid_amount numeric not null default 0;

-- Money already in Vita stays as it is: only payments from now on are asked about.
update money_transactions set owed_checked = true where direction = 'in';

create index if not exists money_transactions_owed_id_idx on money_transactions (owed_id);
