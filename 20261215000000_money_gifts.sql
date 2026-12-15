create type public.money_gift_status as enum ('pending', 'paid', 'claimed', 'failed');

create table public.money_gifts (
  id uuid primary key default gen_random_uuid(),
  sender_user_id uuid not null references auth.users(id),
  recipient_email_hmac bytea not null check (octet_length(recipient_email_hmac) = 32),
  recipient_name text not null check (char_length(recipient_name) between 1 and 60),
  card_message text not null check (char_length(card_message) between 1 and 240),
  sender_name text not null check (char_length(sender_name) between 1 and 60),
  gift_note text not null default '' check (char_length(gift_note) <= 180),
  amount_cents integer not null check (amount_cents between 100 and 50000),
  currency text not null default 'usd' check (currency = 'usd'),
  status public.money_gift_status not null default 'pending',
  provider text not null check (provider ~ '^[a-z][a-z0-9_-]{1,39}$'),
  provider_checkout_session_id text unique,
  provider_payment_intent_id text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.money_gift_provider_events (
  event_id text primary key,
  event_type text not null,
  received_at timestamptz not null default now()
);

create table public.money_gift_recipient_accounts (
  user_id uuid not null references auth.users(id),
  provider text not null check (provider ~ '^[a-z][a-z0-9_-]{1,39}$'),
  provider_account_id text not null check (char_length(provider_account_id) between 1 and 255),
  onboarding_status text not null default 'pending'
    check (onboarding_status in ('pending', 'verified', 'restricted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider),
  unique (provider, provider_account_id)
);

create table public.money_gift_claims (
  gift_id uuid primary key references public.money_gifts(id),
  recipient_user_id uuid not null references auth.users(id),
  payout_provider text not null check (payout_provider ~ '^[a-z][a-z0-9_-]{1,39}$'),
  payout_method text not null check (payout_method ~ '^[a-z][a-z0-9_-]{0,39}$'),
  payout_status text not null default 'pending'
    check (payout_status in ('pending', 'paid', 'failed')),
  payout_idempotency_key text not null unique,
  provider_payout_reference text unique,
  claimed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.money_gifts enable row level security;
alter table public.money_gift_provider_events enable row level security;
alter table public.money_gift_recipient_accounts enable row level security;
alter table public.money_gift_claims enable row level security;

revoke all on public.money_gifts from anon, authenticated;
revoke all on public.money_gift_provider_events from anon, authenticated;
revoke all on public.money_gift_recipient_accounts from anon, authenticated;
revoke all on public.money_gift_claims from anon, authenticated;
grant all on public.money_gifts to service_role;
grant all on public.money_gift_provider_events to service_role;
grant all on public.money_gift_recipient_accounts to service_role;
grant all on public.money_gift_claims to service_role;

create or replace function public.record_verified_money_gift_payment(
  p_event_id text,
  p_event_type text,
  p_gift_id uuid,
  p_checkout_session_id text,
  p_payment_intent_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  gift_row public.money_gifts%rowtype;
begin
  if p_event_id is null or p_event_id = ''
    or p_checkout_session_id is null or p_checkout_session_id = ''
    or p_payment_intent_id is null or p_payment_intent_id = '' then
    raise exception 'Verified provider identifiers are required';
  end if;

  insert into public.money_gift_provider_events (event_id, event_type)
  values (p_event_id, p_event_type)
  on conflict (event_id) do nothing;
  if not found then
    return false;
  end if;

  select * into gift_row
  from public.money_gifts
  where id = p_gift_id
  for update;

  if not found then
    raise exception 'Money gift not found';
  end if;
  if gift_row.status in ('paid', 'claimed')
    and gift_row.provider_checkout_session_id = p_checkout_session_id
    and gift_row.provider_payment_intent_id = p_payment_intent_id then
    return false;
  end if;
  if gift_row.status <> 'pending'
    or gift_row.provider_checkout_session_id <> p_checkout_session_id then
    raise exception 'Gift state or checkout session does not match';
  end if;

  update public.money_gifts
  set status = 'paid',
      provider_payment_intent_id = p_payment_intent_id,
      paid_at = now(),
      updated_at = now()
  where id = p_gift_id;

  return true;
end;
$$;

create or replace function public.record_verified_money_gift_failure(
  p_event_id text,
  p_event_type text,
  p_gift_id uuid,
  p_checkout_session_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  gift_row public.money_gifts%rowtype;
begin
  if p_event_id is null or p_event_id = ''
    or p_checkout_session_id is null or p_checkout_session_id = '' then
    raise exception 'Verified provider identifiers are required';
  end if;

  insert into public.money_gift_provider_events (event_id, event_type)
  values (p_event_id, p_event_type)
  on conflict (event_id) do nothing;
  if not found then
    return false;
  end if;

  select * into gift_row
  from public.money_gifts
  where id = p_gift_id
  for update;

  if not found then
    raise exception 'Money gift not found';
  end if;
  if gift_row.status = 'failed'
    and gift_row.provider_checkout_session_id = p_checkout_session_id then
    return false;
  end if;
  if gift_row.status <> 'pending'
    or gift_row.provider_checkout_session_id <> p_checkout_session_id then
    raise exception 'Gift state or checkout session does not match';
  end if;

  update public.money_gifts
  set status = 'failed',
      updated_at = now()
  where id = p_gift_id;

  return true;
end;
$$;

create or replace function public.claim_paid_money_gift(
  p_gift_id uuid,
  p_recipient_user_id uuid,
  p_payout_provider text,
  p_payout_method text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  gift_row public.money_gifts%rowtype;
begin
  if p_recipient_user_id is null
    or p_payout_provider is null
    or p_payout_provider !~ '^[a-z][a-z0-9_-]{1,39}$'
    or p_payout_method is null
    or p_payout_method !~ '^[a-z][a-z0-9_-]{0,39}$' then
    raise exception 'Verified recipient identity and payout method are required';
  end if;

  perform 1
  from public.money_gift_recipient_accounts
  where user_id = p_recipient_user_id
    and provider = p_payout_provider
    and onboarding_status = 'verified'
  for share;

  if not found then
    raise exception 'Recipient provider onboarding is not verified';
  end if;

  select * into gift_row
  from public.money_gifts
  where id = p_gift_id
  for update;

  if not found or gift_row.status <> 'paid' then
    raise exception 'Only a paid gift can be claimed';
  end if;

  insert into public.money_gift_claims (
    gift_id,
    recipient_user_id,
    payout_provider,
    payout_method,
    payout_idempotency_key
  )
  values (
    p_gift_id,
    p_recipient_user_id,
    p_payout_provider,
    p_payout_method,
    'money-gift-payout:' || p_gift_id::text
  )
  on conflict (gift_id) do nothing;

  if not found then
    return false;
  end if;

  update public.money_gifts
  set status = 'claimed',
      updated_at = now()
  where id = p_gift_id
    and status = 'paid';

  if not found then
    raise exception 'Gift is no longer available to claim';
  end if;

  return true;
end;
$$;

create or replace function public.record_verified_money_gift_payout(
  p_event_id text,
  p_event_type text,
  p_gift_id uuid,
  p_payout_reference text,
  p_payout_status text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  claim_row public.money_gift_claims%rowtype;
begin
  if p_event_id is null or p_event_id = ''
    or p_payout_reference is null or p_payout_reference = ''
    or p_payout_status not in ('paid', 'failed') then
    raise exception 'Verified payout details are required';
  end if;

  insert into public.money_gift_provider_events (event_id, event_type)
  values (p_event_id, p_event_type)
  on conflict (event_id) do nothing;
  if not found then
    return false;
  end if;

  select * into claim_row
  from public.money_gift_claims
  where gift_id = p_gift_id
  for update;

  if not found then
    raise exception 'Claimed gift payout not found';
  end if;
  if claim_row.payout_status = p_payout_status
    and claim_row.provider_payout_reference = p_payout_reference then
    return false;
  end if;
  if claim_row.payout_status <> 'pending' then
    raise exception 'Payout is not in a pending state';
  end if;

  update public.money_gift_claims
  set payout_status = p_payout_status,
      provider_payout_reference = p_payout_reference,
      updated_at = now()
  where gift_id = p_gift_id;

  return true;
end;
$$;

revoke all on function public.record_verified_money_gift_payment(text, text, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.record_verified_money_gift_failure(text, text, uuid, text)
  from public, anon, authenticated;
revoke all on function public.claim_paid_money_gift(uuid, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.record_verified_money_gift_payout(text, text, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.record_verified_money_gift_payment(text, text, uuid, text, text)
  to service_role;
grant execute on function public.record_verified_money_gift_failure(text, text, uuid, text)
  to service_role;
grant execute on function public.claim_paid_money_gift(uuid, uuid, text, text)
  to service_role;
grant execute on function public.record_verified_money_gift_payout(text, text, uuid, text, text)
  to service_role;
