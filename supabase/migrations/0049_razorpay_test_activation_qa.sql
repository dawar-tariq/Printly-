-- ISOLATED QA ONLY. Called by the server only after Razorpay API confirms
-- captured status, amount, currency, order and payment identity. Never expose
-- the finalizer as a client RPC or use it for live transactions.
alter table public.subscription_purchases drop constraint subscription_purchase_payment_state_check;
alter table public.subscription_purchases add constraint subscription_purchase_payment_state_check check (
 (amount_paise>0 and upi_id is not null and payee_name is not null and
  (status not in ('submitted','approved','rejected') or (utr is not null and submitted_at is not null)) and
  (status<>'approved' or (reviewed_at is not null and period_start is not null and period_end is not null and period_end>period_start and (reviewed_by is not null or review_note='Razorpay test payment verified'))))
 or (amount_paise=0 and promo_id is not null and base_amount_paise is not null and status='approved' and upi_id is null and payee_name is null and utr is null and submitted_at is null and reviewed_by is null and reviewed_at is not null and period_start is not null and period_end is not null and period_end>period_start)
);
create or replace function public.guard_razorpay_test_purchase() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if exists(select 1 from public.razorpay_test_orders where purchase_id=old.id) and
   (new.status is distinct from old.status or new.amount_paise is distinct from old.amount_paise or new.shop_id is distinct from old.shop_id) then
   if not (old.status='initiated' and new.status='approved' and new.amount_paise=old.amount_paise and new.shop_id=old.shop_id and
     exists(select 1 from public.razorpay_test_orders where purchase_id=old.id and state='paid' and payment_id is not null)) then
     raise exception 'RAZORPAY_ORDER_LOCKED';
   end if;
 end if;
 return new;
end $$;
create function public.finish_razorpay_test_payment(p_shop uuid,p_purchase uuid,p_actor uuid,p_order text,p_payment text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare owner uuid; purchase public.subscription_purchases%rowtype; gateway public.razorpay_test_orders%rowtype; sub public.shop_subscriptions%rowtype; anchor timestamptz; starts timestamptz; ends timestamptz; months integer; ref text;
begin
 if p_order is null or p_order !~ '^order_[A-Za-z0-9]+$' or p_payment is null or p_payment !~ '^pay_[A-Za-z0-9]{6,30}$' then raise exception 'INVALID_GATEWAY_IDS'; end if;
 select owner_id into owner from public.shops where id=p_shop for update;
 if not found or p_actor is null or owner is distinct from p_actor then raise exception 'OWNER_REQUIRED'; end if;
 select * into purchase from public.subscription_purchases where id=p_purchase and shop_id=p_shop for update;
 if not found then raise exception 'PURCHASE_NOT_FOUND'; end if;
 select * into gateway from public.razorpay_test_orders where purchase_id=p_purchase for update;
 if not found or gateway.shop_id is distinct from p_shop or gateway.order_id is distinct from p_order or gateway.amount_paise is distinct from purchase.amount_paise then raise exception 'ORDER_MISMATCH'; end if;
 if gateway.state='paid' and gateway.payment_id=p_payment and purchase.status='approved' then return to_jsonb(purchase); end if;
 if gateway.state<>'ready' or purchase.status<>'initiated' then raise exception 'BAD_PURCHASE_STATE'; end if;
 insert into public.shop_subscriptions(shop_id) values(p_shop) on conflict(shop_id) do nothing;
 select * into sub from public.shop_subscriptions where shop_id=p_shop for update;
 if sub.is_permanent then raise exception 'PERMANENT_ACCESS'; end if;
 anchor:=greatest(now(),coalesce(sub.expires_at,now())); starts:=case when sub.expires_at>now() then sub.started_at else now() end;
 months:=case purchase.term when 'monthly' then 1 when 'six_months' then 6 when 'yearly' then 12 else null end;
 if months is null then raise exception 'INVALID_TERM'; end if;
 ends:=((anchor at time zone 'Asia/Kolkata')+make_interval(months=>months)) at time zone 'Asia/Kolkata';
 ref:=upper(replace(p_payment,'_',''));
 update public.razorpay_test_orders set state='paid',payment_id=p_payment,updated_at=clock_timestamp() where purchase_id=p_purchase;
 update public.shop_subscriptions set term=purchase.term,started_at=starts,expires_at=ends,updated_at=now() where shop_id=p_shop;
 update public.subscription_purchases set status='approved',utr=ref,submitted_at=now(),reviewed_by=null,reviewed_at=now(),review_note='Razorpay test payment verified',period_start=anchor,period_end=ends,updated_at=now() where id=p_purchase returning * into purchase;
 insert into public.subscription_events(shop_id,purchase_id,actor_id,event,note) values(p_shop,p_purchase,p_actor,'payment_approved','Razorpay test payment verified');
 return to_jsonb(purchase);
end $$;
revoke all on function public.finish_razorpay_test_payment(uuid,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.finish_razorpay_test_payment(uuid,uuid,uuid,text,text) to service_role;
notify pgrst,'reload schema';
