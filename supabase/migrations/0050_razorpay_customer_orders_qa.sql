-- ISOLATED QA ONLY. Customer payments remain test transactions. This does not
-- provide real-money settlement or route funds to an individual shop.
create table public.razorpay_test_customer_orders (
  order_id uuid primary key references public.orders(id) on delete restrict,
  amount_paise integer not null check (amount_paise > 0),
  state text not null check (state in ('reserved','creating','unknown','ready','paid')),
  gateway_order_id text unique check (gateway_order_id is null or gateway_order_id ~ '^order_[A-Za-z0-9]+$'),
  payment_id text unique check (payment_id is null or payment_id ~ '^pay_[A-Za-z0-9]{6,30}$'),
  updated_at timestamptz not null default now(),
  check ((state in ('reserved','creating','unknown') and gateway_order_id is null and payment_id is null) or
         (state='ready' and gateway_order_id is not null and payment_id is null) or
         (state='paid' and gateway_order_id is not null and payment_id is not null))
);
alter table public.razorpay_test_customer_orders enable row level security;
revoke all on public.razorpay_test_customer_orders from public, anon, authenticated, service_role;

-- Preserve all existing pricing, availability, quote and version checks and
-- reserve the external payment atomically with the original draft commit.
create function public.commit_test_razorpay_customer_checkout(p_order_id uuid,p_version bigint,p_rates jsonb,p_gst_bps integer,p_shop jsonb,p_lines jsonb,p_checkout jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare result jsonb; amount integer;
begin
 if p_checkout->>'method' is distinct from 'upi' then raise exception 'INVALID_PAYMENT'; end if;
 amount := (p_checkout->>'total_paise')::integer;
 if amount is null or amount <= 0 then raise exception 'INVALID_TOTAL'; end if;
 result:=public.commit_draft_checkout(p_order_id,p_version,p_rates,p_gst_bps,p_shop,p_lines,p_checkout);
 insert into public.razorpay_test_customer_orders(order_id,amount_paise,state) values(p_order_id,amount,'reserved');
 update public.payments set provider='razorpay_test',raw='{}'::jsonb where order_id=p_order_id;
 return result;
end $$;

-- A separate atomic claim avoids creating another provider order after a lost response.
create function public.claim_test_customer_order(p_order_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare r public.razorpay_test_customer_orders%rowtype; claimed boolean:=false;
begin
 select * into r from public.razorpay_test_customer_orders where order_id=p_order_id for update;
 if not found then return null; end if;
 if r.state='reserved' then update public.razorpay_test_customer_orders set state='creating',updated_at=now() where order_id=p_order_id; r.state:='creating'; claimed:=true; end if;
 return jsonb_build_object('state',r.state,'amount_paise',r.amount_paise,'gateway_order_id',r.gateway_order_id,'claimed',claimed);
end $$;
create function public.get_test_customer_order(p_order_id uuid) returns jsonb
language sql security definer set search_path=pg_catalog,public,pg_temp as $$
 select jsonb_build_object('state',state,'amount_paise',amount_paise,'gateway_order_id',gateway_order_id) from public.razorpay_test_customer_orders where order_id=p_order_id
$$;
create function public.bind_test_customer_order(p_order_id uuid,p_gateway_order_id text) returns boolean
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if p_gateway_order_id is null or p_gateway_order_id !~ '^order_[A-Za-z0-9]+$' then raise exception 'INVALID_ORDER'; end if;
 update public.razorpay_test_customer_orders set state='ready',gateway_order_id=p_gateway_order_id,updated_at=now() where order_id=p_order_id and state='creating';
 return found;
end $$;
create function public.unknown_test_customer_order(p_order_id uuid) returns boolean
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 update public.razorpay_test_customer_orders set state='unknown',updated_at=now() where order_id=p_order_id and state='creating';
 return found;
end $$;

-- While an external payment may exist, legacy UPI reporting, manual approval,
-- cancellation and amount changes cannot race the gateway finalizer.
create function public.guard_test_customer_order() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if exists(select 1 from public.razorpay_test_customer_orders where order_id=old.id and state<>'paid') and
   (new.status is distinct from old.status or new.payment_status is distinct from old.payment_status or
    new.total_paise is distinct from old.total_paise or new.payment_method is distinct from old.payment_method or new.shop_id is distinct from old.shop_id) then
   raise exception 'TEST_GATEWAY_PAYMENT_PENDING';
 end if;
 return new;
end $$;
create trigger guard_test_customer_order before update on public.orders for each row execute function public.guard_test_customer_order();

-- Only the server, after checking the trusted Razorpay API, calls this RPC.
create function public.finish_test_customer_payment(p_order_id uuid,p_gateway_order_id text,p_payment_id text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare o public.orders%rowtype; g public.razorpay_test_customer_orders%rowtype; v_token text;
begin
 if p_gateway_order_id is null or p_gateway_order_id !~ '^order_[A-Za-z0-9]+$' or p_payment_id is null or p_payment_id !~ '^pay_[A-Za-z0-9]{6,30}$' then raise exception 'INVALID_GATEWAY_IDS'; end if;
 select * into o from public.orders where id=p_order_id for update;
 if not found then raise exception 'ORDER_NOT_FOUND'; end if;
 select * into g from public.razorpay_test_customer_orders where order_id=p_order_id for update;
 if not found or g.gateway_order_id is distinct from p_gateway_order_id or g.amount_paise is distinct from o.total_paise then raise exception 'ORDER_MISMATCH'; end if;
 if g.state='paid' and g.payment_id=p_payment_id and o.payment_status='confirmed' then return jsonb_build_object('ok',true,'token',o.token); end if;
 if g.state<>'ready' or o.status<>'draft' or o.payment_method<>'upi' or o.payment_status<>'pending' then raise exception 'BAD_PAYMENT_STATE'; end if;
 perform 1 from public.payments where order_id=p_order_id and provider='razorpay_test' and amount_paise=g.amount_paise and status='created' for update;
 if not found then raise exception 'PAYMENT_MISMATCH'; end if;
 v_token:=public.next_token(o.shop_id);
 update public.razorpay_test_customer_orders set state='paid',payment_id=p_payment_id,updated_at=now() where order_id=p_order_id;
 update public.orders set status='queued',payment_status='confirmed',token=v_token,token_date=current_date,utr=upper(replace(p_payment_id,'_','')),updated_at=now() where id=p_order_id;
 update public.payments set status='confirmed',confirmed_at=now(),utr=upper(replace(p_payment_id,'_','')),updated_at=now() where order_id=p_order_id;
 insert into public.order_status_events(order_id,from_status,to_status,note) values(p_order_id,'draft','queued','Razorpay test payment verified');
 return jsonb_build_object('ok',true,'token',v_token);
end $$;
revoke all on function public.commit_test_razorpay_customer_checkout(uuid,bigint,jsonb,integer,jsonb,jsonb,jsonb), public.claim_test_customer_order(uuid), public.get_test_customer_order(uuid), public.bind_test_customer_order(uuid,text), public.unknown_test_customer_order(uuid), public.finish_test_customer_payment(uuid,text,text), public.guard_test_customer_order() from public,anon,authenticated,service_role;
grant execute on function public.commit_test_razorpay_customer_checkout(uuid,bigint,jsonb,integer,jsonb,jsonb,jsonb), public.claim_test_customer_order(uuid), public.get_test_customer_order(uuid), public.bind_test_customer_order(uuid,text), public.unknown_test_customer_order(uuid), public.finish_test_customer_payment(uuid,text,text) to service_role;
notify pgrst,'reload schema';
