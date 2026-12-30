-- QA ONLY. Requires a trusted scheduled reconciliation caller, concurrency
-- tests, independent financial review and verified launch before production.
-- Refuse to guess the order of pre-existing approved purchases at installation.
do $$ begin
  if exists(select 1 from public.program_owner_attributions a join public.subscription_purchases p on p.shop_id=a.shop_id where p.status='approved') then
    raise exception 'OWNER_REFERRAL_APPROVALS_REQUIRE_RECONCILIATION';
  end if;
end $$;
create table public.program_owner_qualifications (
  shop_id uuid primary key references public.program_owner_attributions(shop_id) on delete restrict,
  referring_shop_id uuid not null references public.program_owner_codes(shop_id) on delete restrict,
  qualified_at timestamptz not null default clock_timestamp()
);
create table public.program_owner_first_approvals (
  shop_id uuid primary key references public.program_owner_attributions(shop_id) on delete restrict,
  purchase_id uuid not null unique references public.subscription_purchases(id) on delete restrict,
  amount_paise bigint not null check (amount_paise>=0),
  recorded_at timestamptz not null default clock_timestamp()
);
create table public.program_owner_milestone_grants (
  referring_shop_id uuid not null references public.program_owner_codes(shop_id) on delete restrict,
  milestone integer not null check (milestone in (10,20)),
  months integer not null check (months=6),
  granted_at timestamptz not null default clock_timestamp(),
  primary key (referring_shop_id,milestone)
);
create table public.program_owner_commissions (
  referred_shop_id uuid primary key references public.program_owner_first_approvals(shop_id) on delete restrict,
  referring_shop_id uuid not null references public.program_owner_codes(shop_id) on delete restrict,
  purchase_id uuid not null unique references public.subscription_purchases(id) on delete restrict,
  payment_paise bigint not null check(payment_paise>=0),
  commission_paise bigint not null check(commission_paise=payment_paise/10),
  recorded_at timestamptz not null default clock_timestamp()
);
alter table public.program_owner_qualifications enable row level security;
alter table public.program_owner_first_approvals enable row level security;
alter table public.program_owner_milestone_grants enable row level security;
alter table public.program_owner_commissions enable row level security;
revoke all on public.program_owner_qualifications,public.program_owner_first_approvals,public.program_owner_milestone_grants,public.program_owner_commissions from public,anon,authenticated,service_role;
grant select on public.program_owner_qualifications,public.program_owner_first_approvals,public.program_owner_milestone_grants,public.program_owner_commissions to service_role;

-- Existing approval paths serialize on the referred shop. The unique shop key
-- remembers the first approval even when it was free; later renewals cannot
-- replace it. This trigger records evidence but does not grant rewards.
create function public.program_record_owner_first_approval() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if tg_op='UPDATE' and old.status='approved' then
    if exists(select 1 from public.program_owner_first_approvals where purchase_id=old.id) and
       (new.status is distinct from old.status or new.amount_paise is distinct from old.amount_paise or new.shop_id is distinct from old.shop_id) then
      raise exception 'OWNER_FIRST_APPROVAL_IMMUTABLE' using errcode='P0001';
    end if;
    return new;
  end if;
  if new.status='approved' and exists(select 1 from public.program_owner_attributions where shop_id=new.shop_id) then
    insert into public.program_owner_first_approvals(shop_id,purchase_id,amount_paise) values(new.shop_id,new.id,new.amount_paise)
      on conflict(shop_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.program_record_owner_first_approval() from public,anon,authenticated,service_role;
create trigger program_owner_first_approval after insert or update on public.subscription_purchases for each row execute function public.program_record_owner_first_approval();

-- Reconcile asynchronously, never inside an auth/login or purchase trigger:
-- the consistent referrer-shop lock serializes milestones and entitlement
-- updates without reversing the existing subscription-review lock order.
create function public.program_reconcile_owner_referrer(p_referrer uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,auth,pg_temp as $$
declare n bigint; m integer; v_sub public.shop_subscriptions%rowtype; v_now timestamptz; v_anchor timestamptz; v_end timestamptz;
begin
  perform 1 from public.shops s join public.program_owner_codes c on c.shop_id=s.id where s.id=p_referrer for update of s;
  if not found then raise exception 'REFERRER_NOT_FOUND' using errcode='P0001'; end if;
  insert into public.program_owner_qualifications(shop_id,referring_shop_id)
    select a.shop_id,a.referring_shop_id from public.program_owner_attributions a
    join public.shops s on s.id=a.shop_id join auth.users u on u.id=s.owner_id
    where a.referring_shop_id=p_referrer and s.kyc_status='approved' and u.last_sign_in_at is not null
    on conflict(shop_id) do nothing;
  select count(*) into n from public.program_owner_qualifications where referring_shop_id=p_referrer;
  foreach m in array array[10,20] loop
    if n>=m and not exists(select 1 from public.program_owner_milestone_grants where referring_shop_id=p_referrer and milestone=m) then
      v_now:=clock_timestamp();
      select * into v_sub from public.shop_subscriptions where shop_id=p_referrer for update;
      v_anchor:=greatest(v_now,coalesce(v_sub.expires_at,v_now));
      v_end:=((v_anchor at time zone 'Asia/Kolkata')+interval '6 months') at time zone 'Asia/Kolkata';
      insert into public.shop_subscriptions(shop_id,term,started_at,expires_at,updated_at)
        values(p_referrer,coalesce(v_sub.term,'grace'),case when v_sub.expires_at>v_now then v_sub.started_at else v_now end,v_end,v_now)
        on conflict(shop_id) do update set term=excluded.term,started_at=excluded.started_at,expires_at=excluded.expires_at,updated_at=excluded.updated_at;
      insert into public.program_owner_milestone_grants(referring_shop_id,milestone,months) values(p_referrer,m,6);
    end if;
  end loop;
  if n>=15 then
    insert into public.program_owner_commissions(referred_shop_id,referring_shop_id,purchase_id,payment_paise,commission_paise)
      select a.shop_id,a.referring_shop_id,f.purchase_id,f.amount_paise,f.amount_paise/10
      from public.program_owner_attributions a join public.program_owner_first_approvals f on f.shop_id=a.shop_id
      where a.referring_shop_id=p_referrer on conflict(referred_shop_id) do nothing;
  end if;
  return jsonb_build_object('qualified_shops',n,'milestone_10',n>=10,'commission_unlocked',n>=15,'milestone_20',n>=20);
end $$;
revoke all on function public.program_reconcile_owner_referrer(uuid) from public,anon,authenticated;
grant execute on function public.program_reconcile_owner_referrer(uuid) to service_role;
