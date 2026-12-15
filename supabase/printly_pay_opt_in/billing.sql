-- Optional Printly-only billing delegation, not a second subscription ledger.
-- Review on a disposable branch FIRST. Do not apply on a managed Inksett database.
begin;
-- Refuse to replace money logic if the server already has different RPCs, including local edits.
do $$
begin
  if (select md5(prosrc) from pg_proc where oid='public.update_subscription_plan(bigint,jsonb,uuid)'::regprocedure) is distinct from 'f8021fa330dd6154fde660d66f911bd6' or
     (select md5(prosrc) from pg_proc where oid='public.review_subscription_purchase(uuid,uuid,text,text)'::regprocedure) is distinct from 'e80daa2df67426be263019653ce207bd'
  then raise exception 'INKSETT_BILLING_REBASE_REQUIRED'; end if;
end $$;

-- Full Printly administrators stay administrators. A billing delegate never gets public.is_admin().
create table public.inksett_billing_access (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  email text not null,
  active boolean not null,
  changed_by uuid not null references public.profiles(id),
  changed_at timestamptz not null default clock_timestamp()
);
create table public.inksett_billing_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  target_id uuid,
  event text not null check (event in ('granted','revoked','plan_changed','receiver_changed')),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.inksett_billing_access enable row level security;
alter table public.inksett_billing_audit enable row level security;
revoke all on public.inksett_billing_access, public.inksett_billing_audit from public, anon, authenticated, service_role;
grant select on public.inksett_billing_access,public.inksett_billing_audit to service_role;
create policy inksett_billing_read on public.inksett_billing_access for select to service_role using (true);
create policy inksett_billing_audit_read on public.inksett_billing_audit for select to service_role using (true);

-- Fail closed for unconfirmed or changed email, deleted/disabled identity, owner or staff affiliation.
create function public.inksett_billing_identity(p_user uuid,p_email text) returns boolean
language sql security definer set search_path=pg_catalog,pg_temp as $$
  select exists(
    select 1 from auth.users u join public.profiles p on p.id=u.id
    where u.id=p_user and u.email_confirmed_at is not null and u.deleted_at is null
      and lower(u.email)=lower(trim(p_email)) and (u.banned_until is null or u.banned_until<=now())
      and p.role='customer'
      and not exists(select 1 from public.shop_staff f where f.user_id=p.id)
      and not exists(select 1 from public.shops s where s.owner_id=p.id)
  );
$$;
revoke all on function public.inksett_billing_identity(uuid,text) from public,anon,authenticated,service_role;

create function public.inksett_can_bill(p_user uuid) returns boolean
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare v_email text;
begin
  -- A billing mutation holds this until commit. A competing revoke must serialize.
  select email into v_email from public.inksett_billing_access where user_id=p_user and active for share;
  if not found then return false; end if;
  return public.inksett_billing_identity(p_user,v_email);
end $$;
revoke all on function public.inksett_can_bill(uuid) from public,anon,authenticated;
grant execute on function public.inksett_can_bill(uuid) to service_role;

create function public.inksett_set_billing(p_actor uuid,p_target uuid,p_enabled boolean,p_email text) returns boolean
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  perform 1 from public.profiles where id=p_actor and role='admin' for share;
  if not found or p_actor=p_target or p_enabled is null then raise exception 'ADMIN_REQUIRED'; end if;
  if p_enabled then
    if not public.inksett_billing_identity(p_target,p_email) then raise exception 'BILLING_NOT_ELIGIBLE'; end if;
    insert into public.inksett_billing_access(user_id,email,active,changed_by)
      values(p_target,lower(trim(p_email)),true,p_actor)
      on conflict(user_id) do update set email=excluded.email,active=true,changed_by=p_actor,changed_at=clock_timestamp()
      where not public.inksett_billing_access.active;
    if not found then raise exception 'BILLING_CHANGED'; end if;
  else
    update public.inksett_billing_access set active=false,changed_by=p_actor,changed_at=clock_timestamp() where user_id=p_target and active;
    if not found then raise exception 'BILLING_CHANGED'; end if;
  end if;
  insert into public.inksett_billing_audit(actor_id,target_id,event) values(p_actor,p_target,case when p_enabled then 'granted' else 'revoked' end);
  return true;
end $$;
revoke all on function public.inksett_set_billing(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.inksett_set_billing(uuid,uuid,boolean,text) to service_role;

-- Bind the owner check and the existing identity update to the same locked shop row.
-- The normal route still validates the form, ownership context, name and photo evidence.
create function public.inksett_update_receiver(p_shop_id uuid,p_actor uuid,p_fields jsonb,p_photo_path text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare v_owner uuid; v_old text; v_new text := nullif(trim(p_fields->>'upi_id'),'');
begin
  select owner_id,upi_id into v_owner,v_old from public.shops where id=p_shop_id for update;
  if not found or v_owner is distinct from p_actor or p_actor is null then raise exception 'OWNER_REQUIRED'; end if;
  perform 1 from public.shop_staff where user_id=p_actor and shop_id=p_shop_id for share;
  if not found then raise exception 'OWNER_REQUIRED'; end if;
  if not (p_fields ? 'upi_id') or (v_new is not null and
       (length(v_new)>80 or v_new !~ '^[a-zA-Z0-9_.-]{2,}@[a-zA-Z][a-zA-Z0-9_.-]{1,}$'))
    then raise exception 'INVALID_UPI'; end if;
  if v_old is distinct from v_new then
    insert into public.inksett_billing_audit(actor_id,target_id,event) values(p_actor,p_shop_id,'receiver_changed');
  end if;
  return public.update_shop_identity(p_shop_id, p_fields || jsonb_build_object('upi_id',v_new), p_photo_path);
end $$;
revoke all on function public.inksett_update_receiver(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.inksett_update_receiver(uuid,uuid,jsonb,text) to service_role;

-- Same two Printly 0011 functions and constraints, with scoped role guards, a no-self-review
-- rule, a normalised duplicate-credit check and a plan-change audit. No changes to is_admin(), shop access, promo, pilot or permanent APIs.
create or replace function public.update_subscription_plan(p_expected_version bigint, p_changes jsonb, p_actor uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_plan public.subscription_plan%rowtype;
begin
  if not exists (select 1 from public.profiles where id = p_actor and role = 'admin') and not public.inksett_can_bill(p_actor) then raise exception 'ADMIN_REQUIRED' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_changes) is distinct from 'object' or p_changes = '{}'::jsonb or exists (
    select 1 from jsonb_object_keys(p_changes) k where k not in ('monthly_paise', 'six_months_paise', 'yearly_paise', 'upi_id', 'payee_name', 'warning_days')
  ) then raise exception 'INVALID_PLAN' using errcode = 'P0001'; end if;
  update public.subscription_plan set
    monthly_paise = case when p_changes ? 'monthly_paise' then (p_changes->>'monthly_paise')::int else monthly_paise end,
    six_months_paise = case when p_changes ? 'six_months_paise' then (p_changes->>'six_months_paise')::int else six_months_paise end,
    yearly_paise = case when p_changes ? 'yearly_paise' then (p_changes->>'yearly_paise')::int else yearly_paise end,
    upi_id = case when p_changes ? 'upi_id' then p_changes->>'upi_id' else upi_id end,
    payee_name = case when p_changes ? 'payee_name' then p_changes->>'payee_name' else payee_name end,
    warning_days = case when p_changes ? 'warning_days' then (p_changes->>'warning_days')::int else warning_days end,
    version = version + 1, updated_at = clock_timestamp(), updated_by = p_actor
    where id = true and version = p_expected_version returning * into v_plan;
  if not found then raise exception 'SETTINGS_CHANGED' using errcode = 'P0001'; end if;
  insert into public.inksett_billing_audit(actor_id,event) values(p_actor,'plan_changed');
  return to_jsonb(v_plan);
end $$;
revoke all on function public.update_subscription_plan(bigint, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.update_subscription_plan(bigint, jsonb, uuid) to service_role;

create or replace function public.review_subscription_purchase(p_purchase_id uuid, p_actor uuid, p_action text, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ref text; v_shop_id uuid; v_purchase public.subscription_purchases%rowtype; v_sub public.shop_subscriptions%rowtype;
        v_anchor timestamptz; v_end timestamptz; v_start timestamptz; v_months int; v_note text := trim(coalesce(p_note, ''));
begin
  if not exists (select 1 from public.profiles where id = p_actor and role = 'admin') and not public.inksett_can_bill(p_actor) then raise exception 'ADMIN_REQUIRED' using errcode = 'P0001'; end if;
  if p_action not in ('approve', 'reject') or p_action is null or length(v_note) > 500 then raise exception 'INVALID_REVIEW' using errcode = 'P0001'; end if;
  if p_action = 'reject' and length(v_note) < 3 then raise exception 'REASON_REQUIRED' using errcode = 'P0001'; end if;
  select shop_id,upper(regexp_replace(utr,'[[:space:]-]','','g')) into v_shop_id,v_ref
    from public.subscription_purchases where id=p_purchase_id;
  if not found then raise exception 'PURCHASE_NOT_FOUND' using errcode = 'P0001'; end if;
  -- Same lock order as a signed Desk decision. Legacy shop approvals keep Printly's own policy.
  if p_action='approve' and v_ref is not null then
    perform pg_advisory_xact_lock(hashtext('inksett:credit'),hashtext(v_ref));
  end if;
  perform 1 from public.shops where id = v_shop_id for update;
  select * into v_purchase from public.subscription_purchases where id = p_purchase_id for update;
  if v_purchase.requested_by=p_actor then raise exception 'ADMIN_REQUIRED'; end if;
  if (p_action = 'approve' and v_purchase.status = 'approved') or (p_action = 'reject' and v_purchase.status = 'rejected') then
    return to_jsonb(v_purchase);
  end if;
  if v_purchase.status <> 'submitted' then raise exception 'BAD_PURCHASE_STATE' using errcode = 'P0001'; end if;
  if p_action = 'approve' then
    if v_ref is null or length(v_ref)<6 or upper(regexp_replace(v_purchase.utr,'[[:space:]-]','','g')) is distinct from v_ref
      then raise exception 'INVALID_REFERENCE'; end if;
    if exists(select 1 from public.orders where payment_method='upi' and payment_status='confirmed'
          and upper(regexp_replace(utr,'[[:space:]-]','','g'))=v_ref) or
       exists(select 1 from public.subscription_purchases where status='approved'
          and upper(regexp_replace(utr,'[[:space:]-]','','g'))=v_ref)
      then raise exception 'DUPLICATE_REFERENCE'; end if;
    select * into v_sub from public.shop_subscriptions where shop_id = v_shop_id for update;
    v_anchor := greatest(now(), coalesce(v_sub.expires_at, now()));
    v_start := case when v_sub.expires_at > now() then v_sub.started_at else now() end;
    v_months := case v_purchase.term when 'monthly' then 1 when 'six_months' then 6 else 12 end;
    -- Calendar months follow the same India time zone used in the UI, even
    -- when UTC and local dates differ near midnight.
    v_end := ((v_anchor at time zone 'Asia/Kolkata') + make_interval(months => v_months)) at time zone 'Asia/Kolkata';
    insert into public.shop_subscriptions(shop_id, term, started_at, expires_at, updated_at)
      values (v_shop_id, v_purchase.term, v_start, v_end, now())
      on conflict (shop_id) do update set term = excluded.term, started_at = excluded.started_at,
        expires_at = excluded.expires_at, updated_at = now();
    update public.subscription_purchases set status = 'approved', reviewed_by = p_actor, reviewed_at = now(),
      review_note = v_note, period_start = v_anchor, period_end = v_end, updated_at = now()
      where id = p_purchase_id returning * into v_purchase;
  else
    update public.subscription_purchases set status = 'rejected', reviewed_by = p_actor, reviewed_at = now(),
      review_note = v_note, updated_at = now() where id = p_purchase_id returning * into v_purchase;
  end if;
  insert into public.subscription_events(shop_id, purchase_id, actor_id, event, note)
    values (v_shop_id, p_purchase_id, p_actor, case when p_action = 'approve' then 'payment_approved' else 'payment_rejected' end, v_note);
  return to_jsonb(v_purchase);
end $$;
revoke all on function public.review_subscription_purchase(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.review_subscription_purchase(uuid, uuid, text, text) to service_role;

commit;
