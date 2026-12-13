-- Optional, independent staging change. One shared UI label; no changes to payees,
-- transaction histories, UPI IDs, entitlement or the original payment functions.
begin;
create table public.printly_pay_brand (
  singleton boolean primary key default true check (singleton),
  display_name text not null check (
    char_length(display_name) between 1 and 36 and display_name = btrim(display_name)
    and display_name !~ '[[:cntrl:]<>@:/]' and position(chr(92) in display_name)=0
    and display_name !~ U&'[\202A-\202E\2066-\2069]'
  ),
  version integer not null default 0 check (version>=0)
);
insert into public.printly_pay_brand(display_name) values ('Printly Pay');
create table public.printly_pay_brand_audit (
  version integer primary key, actor_id uuid not null, old_name text not null,
  new_name text not null, changed_at timestamptz not null default now()
);
alter table public.printly_pay_brand enable row level security;
alter table public.printly_pay_brand_audit enable row level security;
revoke all on public.printly_pay_brand,public.printly_pay_brand_audit from public,anon,authenticated,service_role;
grant select on public.printly_pay_brand to service_role;
create policy service_read_pay_brand on public.printly_pay_brand for select to service_role using (true);

create function public.printly_pay_set_brand(p_actor uuid,p_expected integer,p_name text)
returns integer language plpgsql security definer set search_path='' as $$
declare old_row public.printly_pay_brand%rowtype; revision integer;
begin
  perform 1 from public.profiles where id=p_actor and role='admin' for share;
  if not found then raise exception 'PG_ADMIN_REQUIRED'; end if;
  select * into strict old_row from public.printly_pay_brand where singleton for update;
  if old_row.version is distinct from p_expected then raise exception 'PG_BRAND_STALE'; end if;
  update public.printly_pay_brand set display_name=p_name,version=version+1 where singleton returning version into revision;
  insert into public.printly_pay_brand_audit(version,actor_id,old_name,new_name) values(revision,p_actor,old_row.display_name,p_name);
  return revision;
end $$;
revoke all on function public.printly_pay_set_brand(uuid,integer,text) from public,anon,authenticated;
grant execute on function public.printly_pay_set_brand(uuid,integer,text) to service_role;
commit;
