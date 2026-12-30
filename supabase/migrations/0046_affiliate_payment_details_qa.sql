-- ISOLATED QA ONLY: test placeholder UPI details, not real payment data.
-- Before production, finalize encryption, retention, audit and security review.
create table public.program_affiliate_payment_details (
  affiliate_user_id uuid primary key references public.program_affiliates(user_id) on delete restrict,
  account_name text not null check (length(account_name) between 2 and 100),
  upi_id text not null check (length(upi_id) between 5 and 128),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.program_affiliate_payment_detail_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null references public.profiles(id) on delete restrict,
  affiliate_user_id uuid not null references public.program_affiliates(user_id) on delete restrict,
  action text not null check (action in ('updated','removed','admin_viewed')),
  occurred_at timestamptz not null default clock_timestamp()
);
alter table public.program_affiliate_payment_details enable row level security;
alter table public.program_affiliate_payment_detail_audit enable row level security;
revoke all on public.program_affiliate_payment_details,public.program_affiliate_payment_detail_audit from public,anon,authenticated,service_role;
revoke all on sequence public.program_affiliate_payment_detail_audit_id_seq from public,anon,authenticated,service_role;

-- Trusted callers must derive p_actor from a verified session, never input.
create function public.program_affiliate_payment_self(p_actor uuid,p_action text,p_name text default null,p_upi text default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare d public.program_affiliate_payment_details%rowtype;
begin
  if not exists(select 1 from public.program_affiliates where user_id=p_actor) then raise exception 'AFFILIATE_NOT_FOUND' using errcode='P0001'; end if;
  if p_action='read' then
    select * into d from public.program_affiliate_payment_details where affiliate_user_id=p_actor;
  elsif p_action='save' then
    if p_name is null or length(trim(p_name)) not between 2 and 100 or p_name ~ '[[:cntrl:]]' or p_upi is null or length(p_upi)>128 or p_upi !~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@invalid[.]example$' then raise exception 'INVALID_TEST_DETAILS' using errcode='P0001'; end if;
    insert into public.program_affiliate_payment_details(affiliate_user_id,account_name,upi_id) values(p_actor,trim(p_name),lower(p_upi))
      on conflict(affiliate_user_id) do update set account_name=excluded.account_name,upi_id=excluded.upi_id,updated_at=clock_timestamp() returning * into d;
    insert into public.program_affiliate_payment_detail_audit(actor_id,affiliate_user_id,action) values(p_actor,p_actor,'updated');
  elsif p_action='remove' then
    delete from public.program_affiliate_payment_details where affiliate_user_id=p_actor;
    if found then insert into public.program_affiliate_payment_detail_audit(actor_id,affiliate_user_id,action) values(p_actor,p_actor,'removed'); end if;
  else raise exception 'INVALID_ACTION' using errcode='P0001'; end if;
  if d.affiliate_user_id is null then return null; end if;
  return jsonb_build_object('account_name',d.account_name,'upi_id',d.upi_id,'updated_at',d.updated_at);
end $$;
create function public.program_admin_affiliate_payment_details(p_actor uuid,p_affiliate uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare d public.program_affiliate_payment_details%rowtype;
begin
  if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'ADMIN_REQUIRED' using errcode='P0001'; end if;
  if not exists(select 1 from public.program_affiliates where user_id=p_affiliate) then raise exception 'AFFILIATE_NOT_FOUND' using errcode='P0001'; end if;
  select * into d from public.program_affiliate_payment_details where affiliate_user_id=p_affiliate;
  insert into public.program_affiliate_payment_detail_audit(actor_id,affiliate_user_id,action) values(p_actor,p_affiliate,'admin_viewed');
  if d.affiliate_user_id is null then return null; end if;
  return jsonb_build_object('account_name',d.account_name,'upi_id',d.upi_id,'updated_at',d.updated_at);
end $$;
revoke all on function public.program_affiliate_payment_self(uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.program_admin_affiliate_payment_details(uuid,uuid) from public,anon,authenticated;
grant execute on function public.program_affiliate_payment_self(uuid,text,text,text),public.program_admin_affiliate_payment_details(uuid,uuid) to service_role;
