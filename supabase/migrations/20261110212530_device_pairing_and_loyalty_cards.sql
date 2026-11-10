-- Additive migration. Validate on isolated staging before production deployment.
create table public.device_pairings (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 claim_hash text check(claim_hash ~ '^[a-f0-9]{64}$'), device_name text check(length(device_name)<=80),
 approved_at timestamptz, consumed_at timestamptz,
 expires_at timestamptz not null default now()+interval '5 minutes', created_at timestamptz not null default now(),
 check(expires_at<=created_at+interval '5 minutes')
);
create index device_pairings_owner_created on public.device_pairings(owner_id,created_at desc);
alter table public.device_pairings enable row level security;
revoke all on public.device_pairings from public,anon,authenticated;
grant all on public.device_pairings to service_role;

create table public.loyalty_cards (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 chain_code text not null check(chain_code in ('kaufland','lidl','billa','metro','tmarket','fantastico','cba','other')),
 label text not null check(length(trim(label)) between 1 and 80),
 barcode_value text not null check(length(barcode_value) between 1 and 512 and barcode_value !~ '[[:cntrl:]]'),
 barcode_format text not null check(barcode_format in ('QR_CODE','CODE_128','EAN_13','EAN_8')),
 updated_at timestamptz not null default now(),
 check(barcode_format not in ('EAN_13','EAN_8') or barcode_value ~ '^[0-9]+$'),
 check(barcode_format<>'EAN_13' or length(barcode_value)=13),
 check(barcode_format<>'EAN_8' or length(barcode_value)=8)
);
create index loyalty_cards_owner on public.loyalty_cards(owner_id);
alter table public.loyalty_cards enable row level security;
revoke all on public.loyalty_cards from public,anon,authenticated;
grant select,insert,delete on public.loyalty_cards to authenticated;
grant update(label,chain_code,barcode_value,barcode_format,updated_at) on public.loyalty_cards to authenticated;
create policy loyalty_cards_own on public.loyalty_cards for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
create function public.limit_loyalty_cards() returns trigger language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text,724));
 if (select count(*) from public.loyalty_cards where owner_id=new.owner_id)>=20 then raise exception 'loyalty card limit reached' using errcode='23514'; end if;
 return new;
end;$$;
revoke all on function public.limit_loyalty_cards() from public,anon,authenticated;
create trigger limit_loyalty_cards before insert on public.loyalty_cards for each row execute function public.limit_loyalty_cards();
