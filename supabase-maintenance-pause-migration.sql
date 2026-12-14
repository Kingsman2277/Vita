-- Per-account maintenance pause.
--
-- Adds a `paused` flag to user_profiles. A paused account still signs in,
-- but the app shows a "maintenance in progress" screen instead of the app
-- until the admin un-pauses it. The owner (oldest auth user) can never be
-- paused, so you can't lock yourself out.
--
-- Users can already read their own user_profiles row (existing RLS), which
-- is how the app learns whether to show the maintenance screen. Writes go
-- through the admin-only RPC below.
--
-- Safe to re-run.

alter table public.user_profiles
  add column if not exists paused boolean not null default false,
  add column if not exists paused_at timestamptz;

create or replace function public.admin_set_user_paused(
  target_user_id uuid,
  is_paused boolean
)
returns void
language plpgsql security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'unauthorized';
  end if;
  if target_user_id is null then
    raise exception 'target user id is required';
  end if;
  if target_user_id = (select id from auth.users order by created_at asc limit 1) then
    raise exception 'the owner account cannot be paused';
  end if;
  insert into public.user_profiles (user_id, paused, paused_at)
  values (target_user_id, coalesce(is_paused, false),
          case when is_paused then now() else null end)
  on conflict (user_id) do update
    set paused = excluded.paused,
        paused_at = excluded.paused_at,
        updated_at = now();
end;
$$;

grant execute on function public.admin_set_user_paused(uuid, boolean) to authenticated;
