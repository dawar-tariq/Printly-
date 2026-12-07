-- ISOLATED QA ONLY. Orders may be created at the provider even when the
-- response is lost. Reserve before the network call and never auto-retry an
-- uncertain create. This migration does not enable a payment endpoint.
create table public.razorpay_test_orders (
  purchase_id uuid primary key references public.subscription_purchases(id) on delete restrict,
  shop_id uuid not null references public.shops(id) on delete restrict,
  amount_paise integer not null check (amount_paise > 0),
  state text not null check (state in ('creating','ready','unknown','paid')),
  order_id text unique check (order_id is null or order_id ~ '^order_[A-Za-z0-9]+$'),
  payment_id text unique check (payment_id is null or payment_id ~ '^pay_[A-Za-z0-9]+$'),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check ((state in ('creating','unknown') and order_id is null and payment_id is null) or (state='ready' and order_id is not null and payment_id is null) or (state='paid' and order_id is not null and payment_id is not null))
);
alter table public.razorpay_test_orders enable row level security;
revoke all on public.razorpay_test_orders from public,anon,authenticated,service_role;

-- Lock in the same order as the existing subscription approval logic.
create function public.reserve_razorpay_test_order(p_shop uuid,p_purchase uuid,p_actor uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare owner uuid; purchase public.subscription_purchases%rowtype; existing public.razorpay_test_orders%rowtype;
begin
  select owner_id into owner from public.shops where id=p_shop for update;
  if not found or owner is distinct from p_actor or p_actor is null then raise exception 'OWNER_REQUIRED'; end if;
  select * into purchase from public.subscription_purchases where id=p_purchase and shop_id=p_shop for update;
  if not found or purchase.amount_paise<=0 then raise exception 'PURCHASE_NOT_FOUND'; end if;
  select * into existing from public.razorpay_test_orders where purchase_id=p_purchase;
  if found then return jsonb_build_object('state',existing.state,'order_id',existing.order_id,'amount_paise',existing.amount_paise,'created',false); end if;
  if purchase.status <> 'initiated' then raise exception 'BAD_PURCHASE_STATE'; end if;
  insert into public.razorpay_test_orders(purchase_id,shop_id,amount_paise,state) values(p_purchase,p_shop,purchase.amount_paise,'creating');
  return jsonb_build_object('state','creating','amount_paise',purchase.amount_paise,'created',true);
end $$;

create function public.bind_razorpay_test_order(p_purchase uuid,p_order text) returns boolean
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if p_order is null or p_order !~ '^order_[A-Za-z0-9]+$' then raise exception 'INVALID_ORDER'; end if;
  update public.razorpay_test_orders set state='ready',order_id=p_order,updated_at=clock_timestamp() where purchase_id=p_purchase and state='creating';
  return found;
end $$;
create function public.mark_razorpay_test_unknown(p_purchase uuid) returns boolean
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  update public.razorpay_test_orders set state='unknown',updated_at=clock_timestamp() where purchase_id=p_purchase and state='creating';
  return found;
end $$;

-- Once an external order exists (or may exist), prevent manual cancellation or
-- approval races. A later verified gateway finalizer must update the gateway
-- record and purchase atomically; that finalizer is deliberately not present.
create function public.guard_razorpay_test_purchase() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if exists(select 1 from public.razorpay_test_orders where purchase_id=old.id) and
    (new.status is distinct from old.status or new.amount_paise is distinct from old.amount_paise or new.shop_id is distinct from old.shop_id) then
    raise exception 'RAZORPAY_ORDER_LOCKED';
  end if;
  return new;
end $$;
create trigger guard_razorpay_test_purchase before update on public.subscription_purchases for each row execute function public.guard_razorpay_test_purchase();
revoke all on function public.reserve_razorpay_test_order(uuid,uuid,uuid), public.bind_razorpay_test_order(uuid,text), public.mark_razorpay_test_unknown(uuid), public.guard_razorpay_test_purchase() from public,anon,authenticated,service_role;
grant execute on function public.reserve_razorpay_test_order(uuid,uuid,uuid),public.bind_razorpay_test_order(uuid,text),public.mark_razorpay_test_unknown(uuid) to service_role;
notify pgrst,'reload schema';
-- Read only; verification must never reserve an order as a side effect.
create function public.get_razorpay_test_order(p_shop uuid,p_purchase uuid,p_actor uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare r public.razorpay_test_orders%rowtype;
begin
 if p_actor is null or not exists(select 1 from public.shops where id=p_shop and owner_id=p_actor) then raise exception 'OWNER_REQUIRED'; end if;
 select * into r from public.razorpay_test_orders where purchase_id=p_purchase and shop_id=p_shop;
 if not found then return null; end if;
 return jsonb_build_object('state',r.state,'order_id',r.order_id,'amount_paise',r.amount_paise,'created',false);
end $$;
revoke all on function public.get_razorpay_test_order(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_razorpay_test_order(uuid,uuid,uuid) to service_role;
notify pgrst,'reload schema';
