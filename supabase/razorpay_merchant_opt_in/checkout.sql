-- ISOLATED TEST ONLY. Apply AFTER test_credentials.sql and migrations through 0052.
-- Review and install manually, never against the production database.
begin;
alter table public.razorpay_test_credentials add constraint razorpay_test_credentials_version_unique unique(version);
create table public.merchant_test_bindings (
 kind text not null check(kind in ('customer','subscription')),
 entity_id uuid not null,
 scope text not null,
 version uuid not null,
 shop_id uuid not null references public.shops(id),
 actor uuid references public.profiles(id),
 created_at timestamptz not null default now(),
 primary key(kind,entity_id),
 foreign key(scope,version) references public.razorpay_test_credentials(scope,version),
 check((kind='customer' and scope='shop:'||shop_id::text and actor is null) or (kind='subscription' and scope='platform' and actor is not null))
);
create table public.merchant_test_webhook_inbox (
 version uuid not null references public.razorpay_test_credentials(version),
 event_id text not null check(length(event_id) between 1 and 200),
 body_hash text not null check(body_hash ~ '^[a-f0-9]{64}$'),
 gateway_order_id text not null check(gateway_order_id ~ '^order_[A-Za-z0-9]+$'),
 processed boolean not null default false,
 attempts integer not null default 0,
 last_attempt_at timestamptz,
 created_at timestamptz not null default now(),
 primary key(version,event_id)
);
create index merchant_test_inbox_pending on public.merchant_test_webhook_inbox(last_attempt_at nulls first) where not processed;
alter table public.merchant_test_bindings enable row level security;
alter table public.merchant_test_webhook_inbox enable row level security;
revoke all on public.merchant_test_bindings,public.merchant_test_webhook_inbox from public,anon,authenticated,service_role;
grant select on public.merchant_test_bindings to service_role;
grant select,insert,update on public.merchant_test_webhook_inbox to service_role;
create function public.guard_merchant_test_immutable() returns trigger language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin raise exception 'IMMUTABLE_GATEWAY_BINDING'; end $$;
create trigger immutable_merchant_test_credentials before update or delete on public.razorpay_test_credentials for each row execute function public.guard_merchant_test_immutable();
create trigger immutable_merchant_test_binding before update or delete on public.merchant_test_bindings for each row execute function public.guard_merchant_test_immutable();

-- Capture the shop account/version in the SAME transaction as the priced checkout.
create function public.commit_merchant_test_customer_checkout(p_order_id uuid,p_version bigint,p_rates jsonb,p_gst_bps integer,p_shop jsonb,p_lines jsonb,p_checkout jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare result jsonb; shop uuid; credential uuid;
begin
 select shop_id into strict shop from public.orders where id=p_order_id for update;
 select version into credential from public.razorpay_test_credentials where scope='shop:'||shop::text order by created_at desc,version desc limit 1;
 if credential is null then raise exception 'GATEWAY_NOT_CONFIGURED'; end if;
 insert into public.merchant_test_bindings(kind,entity_id,scope,version,shop_id) values('customer',p_order_id,'shop:'||shop::text,credential,shop);
 result:=public.commit_merchant_test_customer_base(p_order_id,p_version,p_rates,p_gst_bps,p_shop,p_lines,p_checkout);
 if (p_checkout->>'total_paise')::integer <= 0 then raise exception 'INVALID_TOTAL'; end if;
 insert into public.razorpay_test_customer_orders(order_id,amount_paise,state) values(p_order_id,(p_checkout->>'total_paise')::integer,'reserved');
 update public.payments set provider='razorpay_test',raw='{}'::jsonb where order_id=p_order_id;
 return result;
end $$;
create function public.reserve_merchant_test_subscription(p_shop uuid,p_purchase uuid,p_actor uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare result jsonb; credential uuid;
begin
 if not exists(select 1 from public.subscription_purchases where id=p_purchase and shop_id=p_shop and gateway_provider='merchant_test') then raise exception 'LEGACY_GATEWAY_REQUEST'; end if;
 result:=public.reserve_razorpay_test_order(p_shop,p_purchase,p_actor);
 if (result->>'created')::boolean then
  select version into credential from public.razorpay_test_credentials where scope='platform' order by created_at desc,version desc limit 1;
  if credential is null then raise exception 'GATEWAY_NOT_CONFIGURED'; end if;
  insert into public.merchant_test_bindings(kind,entity_id,scope,version,shop_id,actor) values('subscription',p_purchase,'platform',credential,p_shop,p_actor);
 elsif not exists(select 1 from public.merchant_test_bindings where kind='subscription' and entity_id=p_purchase and shop_id=p_shop and actor=p_actor) then
  raise exception 'LEGACY_GATEWAY_REQUEST';
 end if;
 return result;
end $$;
-- No secret material in context. Service-only. Existing gateway/amount remain authoritative.
create function public.merchant_test_context(p_kind text,p_id uuid) returns jsonb
language sql security definer set search_path=pg_catalog,public,pg_temp as $$
 select to_jsonb(t) from (
 select b.*,g.amount_paise,g.state,g.gateway_order_id from public.merchant_test_bindings b join public.razorpay_test_customer_orders g on b.kind='customer' and b.entity_id=g.order_id where b.kind=p_kind and b.entity_id=p_id
 union all
 select b.*,g.amount_paise,g.state,g.order_id as gateway_order_id from public.merchant_test_bindings b join public.razorpay_test_orders g on b.kind='subscription' and b.entity_id=g.purchase_id where b.kind=p_kind and b.entity_id=p_id
 ) t
$$;
create function public.merchant_test_webhook_context(p_version uuid,p_gateway text) returns jsonb
language sql security definer set search_path=pg_catalog,public,pg_temp as $$
 select public.merchant_test_context(b.kind,b.entity_id) from public.merchant_test_bindings b
 where b.version=p_version and (
 (b.kind='customer' and exists(select 1 from public.razorpay_test_customer_orders g where g.order_id=b.entity_id and g.gateway_order_id=p_gateway)) or
 (b.kind='subscription' and exists(select 1 from public.razorpay_test_orders g where g.purchase_id=b.entity_id and g.order_id=p_gateway))) limit 1
$$;
revoke all on function public.guard_merchant_test_immutable(),public.commit_merchant_test_customer_checkout(uuid,bigint,jsonb,integer,jsonb,jsonb,jsonb),public.reserve_merchant_test_subscription(uuid,uuid,uuid),public.merchant_test_context(text,uuid),public.merchant_test_webhook_context(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.commit_merchant_test_customer_checkout(uuid,bigint,jsonb,integer,jsonb,jsonb,jsonb),public.reserve_merchant_test_subscription(uuid,uuid,uuid),public.merchant_test_context(text,uuid),public.merchant_test_webhook_context(uuid,text) to service_role;
-- Fair, bounded provider reconciliation also covers missed/disabled webhook delivery.
create table public.merchant_test_recovery_state (
 kind text not null, entity_id uuid not null, last_checked_at timestamptz,
 primary key(kind,entity_id), foreign key(kind,entity_id) references public.merchant_test_bindings(kind,entity_id)
);
alter table public.merchant_test_recovery_state enable row level security;
revoke all on public.merchant_test_recovery_state from public,anon,authenticated,service_role;
create function public.claim_merchant_test_recovery_batch() returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare row record; context jsonb; batch jsonb:='[]'::jsonb;
begin
 insert into public.merchant_test_recovery_state(kind,entity_id)
 select b.kind,b.entity_id from public.merchant_test_bindings b
 where (public.merchant_test_context(b.kind,b.entity_id)->>'state')='ready'
 on conflict do nothing;
 for row in select r.kind,r.entity_id from public.merchant_test_recovery_state r
 where (r.last_checked_at is null or r.last_checked_at<now()-interval '1 minute')
 and (public.merchant_test_context(r.kind,r.entity_id)->>'state')='ready'
 order by r.last_checked_at nulls first,r.entity_id limit 5 for update skip locked loop
  context:=public.merchant_test_context(row.kind,row.entity_id);
  update public.merchant_test_recovery_state set last_checked_at=now() where kind=row.kind and entity_id=row.entity_id;
  batch:=batch||jsonb_build_array(context);
 end loop;
 return batch;
end $$;
revoke all on function public.claim_merchant_test_recovery_batch() from public,anon,authenticated,service_role;
grant execute on function public.claim_merchant_test_recovery_batch() to service_role;
notify pgrst,'reload schema';
commit;
