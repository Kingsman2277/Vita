-- Vision: your own goals (a trip, a car, a first 5k) alongside the body
-- and savings goals. Widens the type check so 'custom' rows can be saved;
-- the existing RLS policies on goals already scope every row to its owner.
-- Safe to run more than once.
alter table goals drop constraint if exists goals_type_check;
alter table goals add constraint goals_type_check
  check (type = any (array['body'::text, 'financial'::text, 'custom'::text]));
