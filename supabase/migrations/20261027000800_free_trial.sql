-- 7-day free trial: one per person. A trial is tied to the account, the card used at checkout
-- and the device, so a new account on the same phone or with the same card does not get another.
-- Only hashes are stored (card fingerprints come from Stripe, device ids are hashed in the app).

alter table public.profiles
  add column has_used_trial boolean not null default false;

alter table public.subscriptions
  add column trial_end timestamptz,
  add column trial_reminder_sent_at timestamptz;

comment on column public.subscriptions.trial_end is 'End of the free trial; the first charge happens then';

create table public.trial_claims (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('card', 'device')),
  fingerprint_hash text not null check (length(fingerprint_hash) between 16 and 128),
  created_at timestamptz not null default now(),
  unique (kind, fingerprint_hash)
);
-- Service role only. Kept after account deletion (user_id is nulled) so deleting and re-creating
-- an account does not unlock another trial; the hashes cannot be traced back to a person.
alter table public.trial_claims enable row level security;

/** Whether checkout may offer a trial to this user on this device. */
create or replace function public.trial_available(p_user uuid, p_device_hash text)
returns boolean
language sql stable security definer set search_path = public as $$
  select not coalesce((select has_used_trial from public.profiles where id = p_user), true)
     and not exists (
       select 1 from public.trial_claims
       where kind = 'device' and fingerprint_hash = p_device_hash and user_id is distinct from p_user
     );
$$;

/**
 * Record the trial of p_user. Returns false when the card (or device) already had a trial on
 * another account; the caller then ends the new trial immediately so billing starts now.
 */
create or replace function public.claim_trial(p_user uuid, p_card_hash text, p_device_hash text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  reused boolean;
begin
  select exists (
    select 1 from public.trial_claims
    where user_id is distinct from p_user
      and ((kind = 'card' and fingerprint_hash = p_card_hash)
        or (kind = 'device' and fingerprint_hash = p_device_hash))
  ) into reused;

  update public.profiles set has_used_trial = true where id = p_user;
  if reused then
    return false;
  end if;
  if p_card_hash is not null then
    insert into public.trial_claims (user_id, kind, fingerprint_hash)
    values (p_user, 'card', p_card_hash) on conflict (kind, fingerprint_hash) do nothing;
  end if;
  if p_device_hash is not null then
    insert into public.trial_claims (user_id, kind, fingerprint_hash)
    values (p_user, 'device', p_device_hash) on conflict (kind, fingerprint_hash) do nothing;
  end if;
  return true;
end;
$$;

revoke execute on function public.trial_available(uuid, text) from public, anon, authenticated;
revoke execute on function public.claim_trial(uuid, text, text) from public, anon, authenticated;
