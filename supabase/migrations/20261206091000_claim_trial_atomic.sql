-- One trial per person, also when two accounts claim with the same card (or device) at the same moment.
--
-- claim_trial checked for an earlier claim and then inserted with "on conflict do nothing", without looking at whether
-- its own insert won: two concurrent claims both saw no claim and both returned true. Claims of the same card or device
-- now wait for each other (transaction-scoped advisory locks, always card before device), so the second one sees the
-- first and is refused. Same signature, grants and return value.
create or replace function public.claim_trial(p_user uuid, p_card_hash text, p_device_hash text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  reused boolean;
begin
  if p_card_hash is not null then
    perform pg_advisory_xact_lock(hashtext('koshiyam.trial_claim.card'), hashtext(p_card_hash));
  end if;
  if p_device_hash is not null then
    perform pg_advisory_xact_lock(hashtext('koshiyam.trial_claim.device'), hashtext(p_device_hash));
  end if;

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

revoke execute on function public.claim_trial(uuid, text, text) from public, anon, authenticated;
