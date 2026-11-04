-- Mirrored from production (applied 4 Nov 2026 as "expert_board_boundaries") so a database rebuilt from git matches it.
-- All new surfaces are server-only. No mobile grants, no user-editable administrator flags.
create table if not exists public.board_content_drafts (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'cmo' check (kind in ('cmo', 'ceo')),
  created_at timestamptz not null default now(),
  title text not null check (length(title) between 5 and 180),
  body text not null check (length(body) between 50 and 8000),
  sources jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  cost_status text not null default 'uncosted' check (cost_status in ('uncosted', 'modelled')),
  costing jsonb,
  prompt_version text not null,
  reviewed_at timestamptz
);
create table if not exists public.board_request_nonces (nonce uuid primary key, created_at timestamptz not null default now());
create table if not exists public.board_cmo_runs (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now());
alter table public.board_content_drafts enable row level security;
alter table public.board_request_nonces enable row level security;
alter table public.board_cmo_runs enable row level security;
revoke all on public.board_content_drafts, public.board_request_nonces, public.board_cmo_runs from public, anon, authenticated;
grant select, insert, update, delete on public.board_content_drafts, public.board_request_nonces, public.board_cmo_runs to service_role;

alter table public.ai_usage drop constraint if exists ai_usage_agent_check;
alter table public.ai_usage add constraint ai_usage_agent_check
  check (agent in ('structurer', 'nutrition', 'chef', 'dietologist', 'financist', 'logistics', 'cmo', 'ceo'));

create or replace function public.board_audit_basket(p_lines jsonb, p_budget_eur numeric) returns jsonb
language plpgsql immutable security invoker set search_path = '' as $$
declare
  item jsonb; packs numeric; price numeric; total numeric := 0;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 1000 or
    p_budget_eur is null or p_budget_eur::text in ('NaN', 'Infinity', '-Infinity') or p_budget_eur < 0 then
    raise exception 'Invalid basket audit input';
  end if;
  for item in select value from jsonb_array_elements(p_lines) loop
    packs := (item->>'packs')::numeric; price := (item->>'price_eur')::numeric;
    if packs is null or price is null or packs::text in ('NaN', 'Infinity', '-Infinity') or
      price::text in ('NaN', 'Infinity', '-Infinity') or packs < 1 or packs <> trunc(packs) or
      packs > 100000 or price < 0 or price > 100000 then
      raise exception 'Invalid pack count or shelf price';
    end if;
    -- Forecast unit prices may have extra decimal precision. Round each full line, just like checkout.
    total := total + round(packs * price, 2);
  end loop;
  return jsonb_build_object('currency', 'EUR', 'total_eur', round(total, 2),
    'reference_currency', 'BGN', 'reference_total_bgn', round(total * 1.95583, 2),
    'conversion_rate', 1.95583, 'budget_eur', p_budget_eur, 'within_budget', total <= p_budget_eur);
end $$;
revoke all on function public.board_audit_basket(jsonb, numeric) from public, anon, authenticated;
grant execute on function public.board_audit_basket(jsonb, numeric) to service_role;

create or replace function public.board_claim_cmo_run() returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare run_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(741031, 6);
  if (select count(*) from public.board_cmo_runs where created_at >= (now() at time zone 'UTC')::date at time zone 'UTC') >= 3 then
    return null;
  end if;
  insert into public.board_cmo_runs default values returning id into run_id;
  delete from public.board_request_nonces where created_at < now() - interval '1 day';
  return run_id;
end $$;
revoke all on function public.board_claim_cmo_run() from public, anon, authenticated;
grant execute on function public.board_claim_cmo_run() to service_role;

-- Only the API can ask, after verifying the JWT and current administrator identity. No raw session data returned.
create or replace function public.board_dashboard_session_live(p_user_id uuid, p_session_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.sessions s where s.id = p_session_id and s.user_id = p_user_id
    and (s.not_after is null or s.not_after > now()));
$$;
revoke all on function public.board_dashboard_session_live(uuid, uuid) from public, anon, authenticated;
grant execute on function public.board_dashboard_session_live(uuid, uuid) to service_role;

-- Immediate tripwire: quarantine before the price becomes visible to current_offers/baselines.
-- Retain the original row for review. Same product AND store, known positive historical comparison.
create or replace function public.board_price_tripwire() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare previous_price numeric; incoming numeric;
begin
  select coalesce(p.promo_price_eur, p.price_eur) into previous_price
    from public.prices p where p.product_id = new.product_id
      and p.store_id is not distinct from new.store_id and not p.quarantined
      and p.observed_at < new.observed_at and p.observed_at >= new.observed_at - interval '30 days'
    order by p.observed_at desc limit 1;
  incoming := coalesce(new.promo_price_eur, new.price_eur);
  if previous_price > 0 and incoming <= previous_price * 0.1 then
    new.quarantined := true;
    new.quarantine_reason := format('CEO tripwire: >=90%% price drop; %s EUR vs previous %s EUR. Review required.', incoming, previous_price);
  end if;
  return new;
end $$;
revoke all on function public.board_price_tripwire() from public, anon, authenticated;
drop trigger if exists board_price_tripwire on public.prices;
create trigger board_price_tripwire before insert or update of price_eur, promo_price_eur on public.prices
  for each row execute function public.board_price_tripwire();
