-- The 48-hour refund guarantee counts from the INITIAL payment of a subscription.
alter table public.subscriptions
  add column initial_invoice_id text,
  add column initial_paid_at timestamptz;

comment on column public.subscriptions.initial_paid_at is
  'Payment time of the first invoice (billing_reason = subscription_create): start of the 48 h refund window';
