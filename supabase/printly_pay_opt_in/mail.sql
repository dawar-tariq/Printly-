-- Optional. Pilot only. No wallet approvals or mail in the vault. Never expose to the Supabase browser client.
begin;
create table public.inksett_mail (
  account text primary key,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete cascade,
  version uuid not null,
  sealed text not null check(length(sealed) between 39 and 64000),
  mailbox_tag text unique check(mailbox_tag ~ '^[a-f0-9]{64}$'),
  check(account = case when shop_id is null then 'admin:'||actor_id::text else 'shop:'||shop_id::text end)
);
alter table public.inksett_mail enable row level security;
revoke all on public.inksett_mail from public, anon, authenticated;
grant select,insert,update,delete on public.inksett_mail to service_role;
-- A dedicated backend role does not need a database-wide RLS exemption for this table.
create policy inksett_mail_backend on public.inksett_mail for all to service_role using (true) with check (true);

-- A change of owner, role, membership, active status or payee drops all relevant grants (including pending grants).
-- No HTTP from a trigger. Disconnect in the UI BEFORE changing credentials to also revoke at Google.
create function public.inksett_unlink_mail() returns trigger
 language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if tg_table_name='shops' then
  delete from public.inksett_mail where shop_id=old.id;
 elsif tg_table_name='subscription_plan' then
  delete from public.inksett_mail where shop_id is null;
 elsif tg_table_name='shop_staff' then
  delete from public.inksett_mail where shop_id=old.shop_id and actor_id=old.user_id;
 elsif tg_table_name='profiles' then
  delete from public.inksett_mail where actor_id=old.id;
 end if;
 return null;
end $$;
revoke all on function public.inksett_unlink_mail() from public,anon,authenticated;
create trigger inksett_mail_shop after update of owner_id,status,upi_id on public.shops
 for each row when (old.owner_id is distinct from new.owner_id or old.status is distinct from new.status or old.upi_id is distinct from new.upi_id)
 execute function public.inksett_unlink_mail();
create trigger inksett_mail_plan after update of upi_id on public.subscription_plan
 for each row when (old.upi_id is distinct from new.upi_id) execute function public.inksett_unlink_mail();
create trigger inksett_mail_remove_plan after delete on public.subscription_plan
 for each row execute function public.inksett_unlink_mail();
create trigger inksett_mail_role after update of role on public.profiles
 for each row when (old.role is distinct from new.role) execute function public.inksett_unlink_mail();
create trigger inksett_mail_member after delete or update of shop_id,user_id on public.shop_staff
 for each row execute function public.inksett_unlink_mail();

-- Check the dashboard's reported references, not email content. Only IDs from the pending queue
-- and references already held by Printly are input. No credit data is returned or persisted here.
create function public.inksett_mail_conflicts(p_shop uuid,p_reports jsonb) returns uuid[]
 language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select array(
  with requested as (
    select id,ref from jsonb_to_recordset(p_reports) as t(id uuid,ref text) limit 80
  ), active as (
    select o.id,upper(regexp_replace(o.utr,'[[:space:]-]','','g')) as ref
      from public.orders o where p_shop is not null and o.shop_id=p_shop and o.payment_method='upi'
      and o.payment_status='submitted' and o.status='draft' and o.id in (select id from requested)
    union all
    select s.id,upper(regexp_replace(s.utr,'[[:space:]-]','','g')) as ref
      from public.subscription_purchases s where p_shop is null and s.status='submitted' and s.id in (select id from requested)
  )
  select r.id from requested r where r.ref is null or r.ref !~ '^[0-9]{12}$' or
   not exists(select 1 from active a where a.id=r.id and a.ref=r.ref) or
   exists(select 1 from public.orders o where o.payment_method='upi' and
     (o.payment_status='confirmed' or (o.shop_id=p_shop and o.id<>r.id and o.payment_status='submitted'))
     and upper(regexp_replace(o.utr,'[[:space:]-]','','g'))=r.ref) or
   exists(select 1 from public.subscription_purchases s where
     (s.status='approved' or (p_shop is null and s.id<>r.id and s.status='submitted'))
     and upper(regexp_replace(s.utr,'[[:space:]-]','','g'))=r.ref)
 );
$$;
revoke all on function public.inksett_mail_conflicts(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.inksett_mail_conflicts(uuid,jsonb) to service_role;
commit;
