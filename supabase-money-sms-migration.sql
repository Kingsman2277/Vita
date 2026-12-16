-- CIBC text alerts from an iPhone Shortcuts automation.
-- A second key just for the phone, so making it never breaks the Zapier key.
alter table public.ingest_tokens
  add column if not exists phone_token_hash text unique,
  add column if not exists phone_last_used_at timestamptz;

-- Texts name the card only by its last 4 digits ("card ending in 1234"), so
-- each account can hold the last 4 of its card to send texts to the right one.
alter table public.money_accounts
  add column if not exists card_last4 text check (card_last4 ~ '^[0-9]{4}$');
