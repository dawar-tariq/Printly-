-- Optional phone pairing. Run only in a reviewed isolated Printly database first.
-- No payment alerts, raw notification text or wallet credentials in these tables.
begin;
create table public.inksett_devices (
  id uuid primary key default gen_random_uuid(),
  account text not null unique,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete cascade,
  code_hash text unique,
  phone_key text,
  can_confirm boolean not null default false,
  issued timestamptz not null default now(),
  expires timestamptz not null,
  last_seen timestamptz,
  check ((code_hash is null) <> (phone_key is null)),
  check (account = case when shop_id is null then 'admin:'||actor_id::text else 'shop:'||shop_id::text end)
);
create table public.inksett_nonces (
  device_id uuid not null references public.inksett_devices(id) on delete cascade,
  nonce_hash text not null,
  created_at timestamptz not null default now(),
  primary key(device_id,nonce_hash)
);
create index inksett_old_nonces on public.inksett_nonces(created_at);
alter table public.inksett_devices enable row level security;
alter table public.inksett_nonces enable row level security;
revoke all on public.inksett_devices,public.inksett_nonces from public,anon,authenticated;
grant select,insert,update,delete on public.inksett_devices,public.inksett_nonces to service_role;

-- This optional path is disabled in the Next server by default. No alert may invoke it.
-- The server authenticates a P-256 device signature, a fresh nonce and a human
-- attestation first. Recheck role, device, order and bank fields under DB locks.
create function public.inksett_approve(p_device uuid,p_id uuid,p_paise integer,p_payee text,p_ref text,p_checked boolean)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare
 d public.inksett_devices%rowtype;
 o public.orders%rowtype;
 s public.subscription_purchases%rowtype;
 v_shop uuid;
 v_dest text;
 v_result jsonb;
 v_utr text;
begin
 if p_checked is distinct from true or p_ref is null or p_ref !~ '^[A-Z0-9]{8,35}$' or p_ref !~ '[0-9]' or
    p_payee is null or length(p_payee)<4 or p_paise is null or p_paise<=0 then raise exception 'INKSETT_CHECK_REQUIRED'; end if;
 select * into d from public.inksett_devices where id=p_device and phone_key is not null and can_confirm and expires>now() for update;
 if not found then raise exception 'INKSETT_EXPIRED'; end if;
 -- Disallow using one bank reference twice in Inksett, including across shops and account roles.
 perform pg_advisory_xact_lock(hashtext('inksett:credit'),hashtext(p_ref));
 if exists(select 1 from public.orders where payment_method='upi' and payment_status='confirmed'
   and upper(regexp_replace(utr,'[[:space:]-]','','g'))=p_ref) or
   exists(select 1 from public.subscription_purchases where status='approved' and upper(regexp_replace(utr,'[[:space:]-]','','g'))=p_ref)
 then raise exception 'INKSETT_REVIEW_REQUIRED'; end if;
 if d.shop_id is null then
   perform 1 from public.profiles where id=d.actor_id and role='admin' for share;
   if not found then raise exception 'INKSETT_ROLE'; end if;
   select shop_id into v_shop from public.subscription_purchases where id=p_id;
   if not found then raise exception 'INKSETT_STATE'; end if;
   perform 1 from public.shops where id=v_shop for update;
   select * into s from public.subscription_purchases where id=p_id and shop_id=v_shop for update;
   if not found or s.status is distinct from 'submitted' or s.amount_paise is distinct from p_paise or
     s.upi_id is distinct from p_payee or upper(regexp_replace(s.utr,'[[:space:]-]','','g')) is distinct from p_ref
   then raise exception 'INKSETT_STATE'; end if;
   if exists (select 1 from public.shop_subscriptions where shop_id=v_shop and is_permanent)
      then raise exception 'INKSETT_REVIEW_REQUIRED'; end if;
   perform public.review_subscription_purchase(p_id,d.actor_id,'approve','Bank record checked by subscription admin in paired Inksett Desk.');
 else
   perform 1 from public.profiles where id=d.actor_id and role<>'admin' for share;
   if not found then raise exception 'INKSETT_ROLE'; end if;
   perform 1 from public.shops where id=d.shop_id and owner_id=d.actor_id and status='active' for share;
   if not found then raise exception 'INKSETT_ROLE'; end if;
   perform 1 from public.shop_staff where shop_id=d.shop_id and user_id=d.actor_id for share;
   if not found then raise exception 'INKSETT_ROLE'; end if;
   select * into o from public.orders where id=p_id and shop_id=d.shop_id and status='draft' and payment_method='upi' and payment_status='submitted' for update;
   if not found or o.total_paise is distinct from p_paise then raise exception 'INKSETT_STATE'; end if;
   select raw->>'checkout_upi_id' into v_dest from public.payments where order_id=p_id and status='submitted'
     and provider='upi' and amount_paise=p_paise and utr is not distinct from o.utr for update;
   v_utr:=upper(regexp_replace(coalesce(o.utr,''),'[[:space:]-]','','g'));
   if v_dest is distinct from p_payee or (v_utr<>'' and v_utr<>p_ref) then raise exception 'INKSETT_DETAILS'; end if;
   -- Never allow the duplicate-warning override via a device.
   v_result:=public.decide_shop_upi_payment_checked(p_id,d.shop_id,'confirm',d.actor_id,p_ref,false);
   if v_result->>'outcome' is distinct from 'confirmed' then raise exception 'INKSETT_REVIEW_REQUIRED'; end if;
 end if;
 return true;
end $$;
revoke all on function public.inksett_approve(uuid,uuid,integer,text,text,boolean) from public,anon,authenticated;
grant execute on function public.inksett_approve(uuid,uuid,integer,text,text,boolean) to service_role;
commit;
