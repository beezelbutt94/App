-- Staging inbox; no direct promotion to public.prices.
create table if not exists public.tinyfish_ingestion_batches (
 run_id text primary key,
 chain_code text not null references public.chains(code),
 status text not null check(status in ('pending_review','empty','rejected','promoted')),
 item_count integer not null check(item_count between 0 and 1000),
 payload jsonb not null,
 received_at timestamptz not null default now()
);
alter table public.tinyfish_ingestion_batches enable row level security;
revoke all on public.tinyfish_ingestion_batches from anon,authenticated;
