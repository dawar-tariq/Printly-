-- ISOLATED QA ONLY. Reviewed copies of 0011 checkout and 0017 offer start.
-- Preserve original functions; only merchant copies remove UPI requirements.
-- Apply after checkout.sql, before enabling flags. Transactional and service-only.
begin;
alter table public.subscription_purchases add column gateway_provider text check(gateway_provider is null or gateway_provider='merchant_test');
alter table public.subscription_purchases drop constraint subscription_purchase_payment_state_check;
alter table public.subscription_purchases add constraint subscription_purchase_payment_state_check check (
 (amount_paise>0 and ((gateway_provider is null and upi_id is not null and payee_name is not null) or (gateway_provider is not distinct from 'merchant_test' and upi_id is null and payee_name is null)) and
 (status not in ('submitted','approved','rejected') or (utr is not null and submitted_at is not null)) and
 (status<>'approved' or (reviewed_at is not null and period_start is not null and period_end is not null and period_end>period_start and (reviewed_by is not null or review_note='Razorpay test payment verified'))))
 or (amount_paise=0 and promo_id is not null and base_amount_paise is not null and status='approved' and upi_id is null and payee_name is null and utr is null and submitted_at is null and reviewed_by is null and reviewed_at is not null and period_start is not null and period_end is not null and period_end>period_start)
);
create function public.commit_merchant_test_customer_base(p_order_id uuid, p_version bigint, p_rates jsonb, p_gst_bps int, p_shop jsonb, p_lines jsonb, p_checkout jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_shop public.shops%rowtype;
  v_rates jsonb;
  v_gst jsonb;
  v_gst_text text;
  v_gst_bps int := 1800;
  v_line record;
  v_line_count int;
  v_total_lines bigint := 0;
  v_method text := p_checkout->>'method';
  v_token text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND' using errcode = 'P0001'; end if;
  if v_order.status <> 'draft' or v_order.payment_method is not null then raise exception 'ORDER_LOCKED' using errcode = 'P0001'; end if;
  if v_order.draft_version is distinct from p_version then raise exception 'ORDER_CHANGED' using errcode = 'P0001'; end if;
  select * into v_shop from public.shops where id = v_order.shop_id for update;
  if not found or v_shop.status <> 'active' then raise exception 'SHOP_UNAVAILABLE' using errcode = 'P0001'; end if;
  if not public.shop_subscription_active(v_order.shop_id) then raise exception 'SHOP_UNAVAILABLE' using errcode = 'P0001'; end if;
  if jsonb_build_object('name', v_shop.name, 'upi_id', v_shop.upi_id, 'eta_minutes', v_shop.eta_minutes,
       'rush_surcharge_bps', v_shop.rush_surcharge_bps, 'status', v_shop.status) is distinct from p_shop then
    raise exception 'PRICING_CHANGED' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.id), '[]'::jsonb) into v_rates
  from (select id, service, paper_size, color, sides, paper_gsm, option, unit, price_paise
        from public.rate_card where shop_id = v_order.shop_id) r;
  if v_rates is distinct from p_rates then raise exception 'PRICING_CHANGED' using errcode = 'P0001'; end if;
  lock table public.platform_settings in share mode;
  select value into v_gst from public.platform_settings where key = 'gst_bps';
  v_gst_text := v_gst #>> '{}';
  if v_gst_text ~ '^[0-9]{1,4}$' and v_gst_text::int <= 5000 then v_gst_bps := v_gst_text::int; end if;
  if v_gst_bps is distinct from p_gst_bps then raise exception 'PRICING_CHANGED' using errcode = 'P0001'; end if;
  if v_method not in ('upi', 'cod') or v_method is null then raise exception 'INVALID_PAYMENT' using errcode = 'P0001'; end if;
  if v_method <> 'upi' or not exists(select 1 from public.merchant_test_bindings where kind='customer' and entity_id=p_order_id and shop_id=v_order.shop_id) then raise exception 'GATEWAY_NOT_CONFIGURED'; end if;
  if exists(select 1 from jsonb_array_elements(p_rates) r where r->>'unit'='duplex_sheet') and p_checkout->>'pricing_engine' is distinct from 'duplex-v1' then raise exception 'PRICING_CHANGED'; end if;
  if jsonb_typeof(p_lines) <> 'array' then raise exception 'INVALID_LINES' using errcode = 'P0001'; end if;
  select count(*) into v_line_count from public.order_items where order_id = p_order_id;
  if v_line_count = 0 then raise exception 'EMPTY_ORDER' using errcode = 'P0001'; end if;
  if v_line_count <> jsonb_array_length(p_lines) or v_line_count <> (select count(distinct value->>'id') from jsonb_array_elements(p_lines)) then
    raise exception 'ORDER_CHANGED' using errcode = 'P0001';
  end if;
  for v_line in select * from jsonb_to_recordset(p_lines) as x(id uuid, unit_price_paise int, line_total_paise int) loop
    if v_line.unit_price_paise < 0 or v_line.line_total_paise < 0 then raise exception 'INVALID_LINES' using errcode = 'P0001'; end if;
    update public.order_items set unit_price_paise = v_line.unit_price_paise, line_total_paise = v_line.line_total_paise
      where id = v_line.id and order_id = p_order_id;
    if not found then raise exception 'ORDER_CHANGED' using errcode = 'P0001'; end if;
    v_total_lines := v_total_lines + v_line.line_total_paise;
  end loop;
  if v_total_lines <> (p_checkout->>'subtotal_paise')::bigint or
     (p_checkout->>'total_paise')::bigint <> v_total_lines + (p_checkout->>'tax_paise')::bigint or
     (p_checkout->>'total_paise')::bigint < 0 then raise exception 'INVALID_TOTAL' using errcode = 'P0001'; end if;
  if v_method = 'cod' then v_token := public.next_token(v_order.shop_id); end if;
  update public.orders set
    customer_name = p_checkout->>'customer_name', customer_phone = p_checkout->>'customer_phone',
    customer_email = coalesce(p_checkout->>'customer_email', ''), notes = coalesce(p_checkout->>'notes', ''),
    rush = coalesce((p_checkout->>'rush')::boolean, false), subtotal_paise = (p_checkout->>'subtotal_paise')::int,
    discount_paise = 0, tax_paise = (p_checkout->>'tax_paise')::int, total_paise = (p_checkout->>'total_paise')::int,
    commission_paise = 0, payment_method = v_method::public.payment_method,
    checkout_quote_token = p_checkout->>'quote_token', eta_minutes = v_shop.eta_minutes, token = v_token,
    token_date = case when v_method = 'cod' then current_date else token_date end,
    status = case when v_method = 'cod' then 'queued'::public.order_status else 'draft'::public.order_status end,
    payment_status = case when v_method = 'cod' then 'cod_pending'::public.payment_status else 'pending'::public.payment_status end,
    updated_at = now() where id = p_order_id;
  insert into public.payments(order_id, provider, amount_paise, status, raw)
  values (p_order_id, v_method, (p_checkout->>'total_paise')::int, case when v_method = 'cod' then 'cod_pending' else 'created' end,
    case when v_method = 'upi' then jsonb_build_object('checkout_upi_id', v_shop.upi_id, 'checkout_shop_name', v_shop.name) else '{}'::jsonb end)
  on conflict (order_id) do update set provider = excluded.provider, amount_paise = excluded.amount_paise,
    status = excluded.status, raw = excluded.raw, updated_at = now();
  if v_method = 'cod' then
    insert into public.order_status_events(order_id, from_status, to_status, note)
    values (p_order_id, 'draft', 'queued', 'COD order placed — token assigned');
  end if;
  return jsonb_build_object('token', v_token);
end $$;

create function public.start_merchant_test_subscription_with_offer(p_shop_id uuid,p_actor uuid,p_term text,p_code text,p_request_key uuid,p_expected_quote jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_owner uuid; v_purchase public.subscription_purchases%rowtype; v_sub public.shop_subscriptions%rowtype;
  v_plan public.subscription_plan%rowtype; v_quote jsonb; v_code text := nullif(upper(trim(coalesce(p_code,''))),'');
  v_anchor timestamptz; v_start timestamptz; v_end timestamptz; v_now timestamptz; v_months integer; v_amount integer;
begin
  -- The lock-then-count protocol relies on a fresh statement snapshot after
  -- waiting. Fail closed if a caller changes PostgreSQL's default isolation.
  if current_setting('transaction_isolation') <> 'read committed' then raise exception 'SUBSCRIPTION_ISOLATION_UNSUPPORTED' using errcode='P0001'; end if;
  select owner_id into v_owner from public.shops where id=p_shop_id for update;
  if not found then raise exception 'SHOP_NOT_FOUND' using errcode='P0001'; end if;
  if v_owner is distinct from p_actor then raise exception 'OWNER_REQUIRED' using errcode='P0001'; end if;
  if p_request_key is null then raise exception 'REQUEST_KEY_REQUIRED' using errcode='P0001'; end if;
  select * into v_purchase from public.subscription_purchases where shop_id=p_shop_id and request_key=p_request_key;
  if found then
    -- The original response may have been lost. Always return that outcome,
    -- even if the owner has since selected a different term or code; never
    -- create a second purchase under an unresolved idempotency key.
    return jsonb_build_object('purchase',to_jsonb(v_purchase),'existing',true,
      'different_selection',(v_purchase.term is distinct from p_term or v_purchase.promo_code is distinct from v_code));
  end if;
  select * into v_purchase from public.subscription_purchases where shop_id=p_shop_id and status in ('initiated','submitted') for update;
  if found then return jsonb_build_object('purchase',to_jsonb(v_purchase),'existing',true); end if;
  if exists(select 1 from public.shop_subscriptions where shop_id=p_shop_id and is_permanent) then raise exception 'PERMANENT_ACCESS' using errcode='P0001'; end if;
  -- Plan and code edits serialize with purchase creation. All starts for the
  -- same code lock this row, making both global and per-shop caps atomic.
  select * into v_plan from public.subscription_plan where id=true for share;
  if v_code is not null then perform 1 from public.subscription_promos where code=v_code for update; end if;
  v_quote := public.subscription_offer_quote_internal(p_shop_id,p_term,v_code);
  if v_quote is distinct from p_expected_quote then raise exception 'SUBSCRIPTION_QUOTE_CHANGED' using errcode='P0001'; end if;
  v_amount := (v_quote->>'amount_paise')::integer;
  if v_amount > 0 then
    if not exists(select 1 from public.razorpay_test_credentials where scope='platform') then raise exception 'SUBSCRIPTION_NOT_CONFIGURED'; end if;
    insert into public.subscription_purchases(shop_id,requested_by,term,amount_paise,upi_id,payee_name,gateway_provider,base_amount_paise,monthly_reference_paise,discount_paise,promo_id,promo_code,request_key)
      values(p_shop_id,p_actor,p_term,v_amount,null,null,'merchant_test',(v_quote->>'base_paise')::integer,
        (v_quote->>'monthly_reference_paise')::integer,(v_quote->>'discount_paise')::integer,(v_quote->>'promo_id')::uuid,v_code,p_request_key) returning * into v_purchase;
    insert into public.subscription_events(shop_id,purchase_id,actor_id,event) values(p_shop_id,v_purchase.id,p_actor,'purchase_started');
  else
    if v_code is null then raise exception 'INVALID_PROMO' using errcode='P0001'; end if;
    select * into v_sub from public.shop_subscriptions where shop_id=p_shop_id for update;
    v_now := clock_timestamp();
    v_anchor := greatest(v_now,coalesce(v_sub.expires_at,v_now));
    v_start := case when v_sub.expires_at > v_now then v_sub.started_at else v_now end;
    v_months := case p_term when 'monthly' then 1 when 'six_months' then 6 else 12 end;
    v_end := ((v_anchor at time zone 'Asia/Kolkata') + make_interval(months => v_months)) at time zone 'Asia/Kolkata';
    insert into public.shop_subscriptions(shop_id,term,started_at,expires_at,updated_at) values(p_shop_id,p_term,v_start,v_end,v_now)
      on conflict(shop_id) do update set term=excluded.term,started_at=excluded.started_at,expires_at=excluded.expires_at,updated_at=v_now;
    insert into public.subscription_purchases(shop_id,requested_by,term,amount_paise,upi_id,payee_name,status,reviewed_at,period_start,period_end,
      base_amount_paise,monthly_reference_paise,discount_paise,promo_id,promo_code,request_key)
      values(p_shop_id,p_actor,p_term,0,null,null,'approved',v_now,v_anchor,v_end,(v_quote->>'base_paise')::integer,
        (v_quote->>'monthly_reference_paise')::integer,(v_quote->>'discount_paise')::integer,(v_quote->>'promo_id')::uuid,v_code,p_request_key) returning * into v_purchase;
    insert into public.subscription_events(shop_id,purchase_id,actor_id,event) values(p_shop_id,v_purchase.id,p_actor,'promo_free_activated');
  end if;
  return jsonb_build_object('purchase',to_jsonb(v_purchase),'existing',false);
end $$;

revoke all on function public.commit_merchant_test_customer_base(uuid,bigint,jsonb,integer,jsonb,jsonb,jsonb),public.start_merchant_test_subscription_with_offer(uuid,uuid,text,text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.start_merchant_test_subscription_with_offer(uuid,uuid,text,text,uuid,jsonb) to service_role;
-- Manual payment reports/approvals may not bypass captured merchant checkout.
create function public.guard_merchant_test_purchase() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if old.gateway_provider is distinct from new.gateway_provider then raise exception 'IMMUTABLE_GATEWAY_BINDING'; end if;
 if old.gateway_provider='merchant_test' and new.status is distinct from old.status then
  if not ((old.status='initiated' and new.status='cancelled' and not exists(select 1 from public.razorpay_test_orders where purchase_id=old.id)) or
    (old.status='initiated' and new.status='approved' and exists(select 1 from public.razorpay_test_orders where purchase_id=old.id and state='paid'))) then
   raise exception 'CAPTURED_GATEWAY_PAYMENT_REQUIRED';
  end if;
 end if;
 return new;
end $$;
create trigger guard_merchant_test_purchase before update on public.subscription_purchases for each row execute function public.guard_merchant_test_purchase();
revoke all on function public.guard_merchant_test_purchase() from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
