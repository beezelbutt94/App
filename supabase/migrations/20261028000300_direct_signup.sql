-- Sign-up through the API (POST /api/auth/signup) instead of Supabase's confirmation e-mail: the built-in
-- mail sender allows about two e-mails an hour, so most new users never got their link and could not get in.
-- The API creates the account already confirmed; this table limits how fast one address can do that.

create table public.signup_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index signup_attempts_ip_idx on public.signup_attempts (ip_hash, created_at desc);
alter table public.signup_attempts enable row level security; -- no policies: only the service role writes it

-- Whether an e-mail already has an account, and whether it ever got past confirmation. Service role only.
create function public.auth_user_state(p_email text)
returns table (id uuid, confirmed boolean, signed_in boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email_confirmed_at is not null, u.last_sign_in_at is not null
  from auth.users u
  where lower(u.email) = lower(p_email)
  limit 1;
$$;
revoke execute on function public.auth_user_state(text) from public, anon, authenticated;
