-- Billing secrets in Supabase Vault, so payments need one setting: STRIPE_SECRET_KEY in Vercel.
-- On the first checkout the API creates the Stripe prices and webhook endpoint itself and stores the key and
-- the endpoint's signing secret here; the stripe-webhook Edge Function reads them (its own function secrets,
-- if set, are the fallback). Only the service role may call these functions.
-- plpgsql bodies are not resolved at creation, so this also replays on a plain Postgres without Vault (CI).

create or replace function public.billing_secret_put(p_name text, p_value text) returns void
language plpgsql volatile security definer set search_path = public, vault as $$
declare
  existing uuid;
begin
  if p_name not in ('stripe_secret_key', 'stripe_webhook_secret') then
    raise exception 'unknown billing secret %', p_name;
  end if;
  if p_value is null or length(p_value) < 10 then
    raise exception 'empty billing secret %', p_name;
  end if;
  select id into existing from vault.secrets where name = 'koshiyam_' || p_name;
  if existing is null then
    perform vault.create_secret(p_value, 'koshiyam_' || p_name, 'КоШиЯм billing (written by the API)');
  else
    perform vault.update_secret(existing, p_value);
  end if;
end;
$$;

create or replace function public.billing_secret(p_name text) returns text
language plpgsql stable security definer set search_path = public, vault as $$
declare
  value text;
begin
  select decrypted_secret into value from vault.decrypted_secrets where name = 'koshiyam_' || p_name;
  return value;
end;
$$;

revoke execute on function public.billing_secret_put(text, text), public.billing_secret(text) from public, anon, authenticated;
grant execute on function public.billing_secret_put(text, text), public.billing_secret(text) to service_role;
