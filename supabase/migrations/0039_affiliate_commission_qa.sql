-- ISOLATED QA ONLY. Do not apply to production: affiliate account verification,
-- fraud controls, payout UI and financial review are not complete. This migration
-- activates the commission trigger on QA purchases, not on the live project.
create table public.program_affiliate_commissions (
  purchase_id uuid primary key references public.subscription_purchases(id) on delete restrict,
  affiliate_user_id uuid not null references public.program_affiliates(user_id) on delete restrict,
  shop_id uuid not null references public.shops(id) on delete restrict,
  payment_paise bigint not null check (payment_paise >= 0),
  rate_bps integer not null check (rate_bps = 3000),
  commission_paise bigint not null check (commission_paise = (payment_paise * rate_bps / 10000)),
  recorded_at timestamptz not null default clock_timestamp()
);
create index program_affiliate_commissions_recipient on public.program_affiliate_commissions(affiliate_user_id, recorded_at);
create table public.program_affiliate_payouts (
  id uuid primary key default gen_random_uuid(),
  request_key uuid not null unique,
  affiliate_user_id uuid not null references public.program_affiliates(user_id) on delete restrict,
  amount_paise bigint not null check (amount_paise > 0),
  method text not null check (method in ('bank','upi')),
  external_reference text not null unique check (length(external_reference) between 6 and 100),
  note text not null default '' check (length(note) <= 500),
  recorded_by uuid not null references public.profiles(id) on delete restrict,
  recorded_at timestamptz not null default clock_timestamp()
);
alter table public.program_affiliate_commissions enable row level security;
alter table public.program_affiliate_payouts enable row level security;
revoke all on public.program_affiliate_commissions, public.program_affiliate_payouts from public, anon, authenticated, service_role;
grant select on public.program_affiliate_commissions, public.program_affiliate_payouts to service_role;

create function public.program_record_affiliate_commission() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_affiliate uuid;
begin
  if tg_op = 'UPDATE' and old.status = 'approved' then
    if new.status is distinct from old.status or new.amount_paise is distinct from old.amount_paise or new.shop_id is distinct from old.shop_id then
      raise exception 'APPROVED_PURCHASE_IMMUTABLE' using errcode='P0001';
    end if;
    return new;
  end if;
  if new.status <> 'approved' then return new; end if;
  select a.affiliate_user_id into v_affiliate from public.program_affiliate_attributions a where a.shop_id=new.shop_id;
  if v_affiliate is null then return new; end if;
  -- Serialize approvals with payout balance checks for this affiliate.
  perform 1 from public.program_affiliates where user_id=v_affiliate for update;
  insert into public.program_affiliate_commissions(purchase_id,affiliate_user_id,shop_id,payment_paise,rate_bps,commission_paise)
    values(new.id,v_affiliate,new.shop_id,new.amount_paise,3000,(new.amount_paise::bigint*3000)/10000);
  return new;
end $$;
revoke all on function public.program_record_affiliate_commission() from public, anon, authenticated, service_role;
create trigger program_affiliate_commission_on_approval after insert or update on public.subscription_purchases
  for each row execute function public.program_record_affiliate_commission();

-- This records an already-performed external payment; it never initiates one.
-- The per-affiliate row lock makes available balance and concurrent payouts safe.
create function public.program_record_affiliate_payout(p_actor uuid,p_affiliate uuid,p_amount bigint,p_method text,p_reference text,p_note text,p_request_key uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v_existing public.program_affiliate_payouts%rowtype; v_earned bigint; v_paid bigint; v_ref text:=upper(trim(coalesce(p_reference,''))); v_note text:=trim(coalesce(p_note,''));
begin
  if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'ADMIN_REQUIRED' using errcode='P0001'; end if;
  if p_request_key is null or p_amount is null or p_amount <= 0 or p_method is null or p_method not in ('bank','upi') or length(v_ref) not between 6 and 100 or length(v_note)>500 then raise exception 'INVALID_PAYOUT' using errcode='P0001'; end if;
  perform 1 from public.program_affiliates where user_id=p_affiliate for update;
  if not found then raise exception 'AFFILIATE_NOT_FOUND' using errcode='P0001'; end if;
  select * into v_existing from public.program_affiliate_payouts where request_key=p_request_key;
  if found then
    if v_existing.affiliate_user_id is distinct from p_affiliate or v_existing.amount_paise is distinct from p_amount or v_existing.method is distinct from p_method or v_existing.external_reference is distinct from v_ref or v_existing.note is distinct from v_note or v_existing.recorded_by is distinct from p_actor then raise exception 'PAYOUT_REQUEST_CONFLICT' using errcode='P0001'; end if;
    return to_jsonb(v_existing);
  end if;
  select coalesce(sum(commission_paise),0) into v_earned from public.program_affiliate_commissions where affiliate_user_id=p_affiliate;
  select coalesce(sum(amount_paise),0) into v_paid from public.program_affiliate_payouts where affiliate_user_id=p_affiliate;
  if p_amount > v_earned-v_paid then raise exception 'INSUFFICIENT_COMMISSION_BALANCE' using errcode='P0001'; end if;
  insert into public.program_affiliate_payouts(request_key,affiliate_user_id,amount_paise,method,external_reference,note,recorded_by)
    values(p_request_key,p_affiliate,p_amount,p_method,v_ref,v_note,p_actor) returning * into v_existing;
  return to_jsonb(v_existing);
end $$;
revoke all on function public.program_record_affiliate_payout(uuid,uuid,bigint,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.program_record_affiliate_payout(uuid,uuid,bigint,text,text,text,uuid) to service_role;
