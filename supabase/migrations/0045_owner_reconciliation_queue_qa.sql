-- ISOLATED QA ONLY: bounded round-robin owner reward reconciliation.
-- The scheduled call is installed separately after checking the QA project.
-- Not production ready: event semantics, concurrency and financial review remain.
create table public.program_owner_reconcile_queue (
  referring_shop_id uuid primary key references public.program_owner_codes(shop_id) on delete restrict,
  last_attempted_at timestamptz,
  last_succeeded_at timestamptz,
  last_error_code text,
  check (last_error_code is null or length(last_error_code)=5)
);
alter table public.program_owner_reconcile_queue enable row level security;
revoke all on public.program_owner_reconcile_queue from public,anon,authenticated,service_role;
grant select on public.program_owner_reconcile_queue to service_role;

create function public.program_reconcile_owner_batch(p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare r record; succeeded integer:=0; failed integer:=0; code text;
begin
  if p_limit is null or p_limit<1 or p_limit>50 then raise exception 'INVALID_BATCH_SIZE' using errcode='P0001'; end if;
  -- Do not rely on a fixed UUID cursor: newly created referrers join the queue.
  insert into public.program_owner_reconcile_queue(referring_shop_id)
    select shop_id from public.program_owner_codes on conflict do nothing;
  for r in select referring_shop_id from public.program_owner_reconcile_queue
    order by last_attempted_at nulls first,referring_shop_id limit p_limit for update skip locked loop
    begin
      perform public.program_reconcile_owner_referrer(r.referring_shop_id);
      update public.program_owner_reconcile_queue set last_attempted_at=clock_timestamp(),last_succeeded_at=clock_timestamp(),last_error_code=null where referring_shop_id=r.referring_shop_id;
      succeeded:=succeeded+1;
    exception when others then
      get stacked diagnostics code = returned_sqlstate;
      update public.program_owner_reconcile_queue set last_attempted_at=clock_timestamp(),last_error_code=code where referring_shop_id=r.referring_shop_id;
      failed:=failed+1;
    end;
  end loop;
  return jsonb_build_object('succeeded',succeeded,'failed',failed);
end $$;
revoke all on function public.program_reconcile_owner_batch(integer) from public,anon,authenticated;
grant execute on function public.program_reconcile_owner_batch(integer) to service_role;
