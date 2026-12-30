-- Isolated candidate. Requires account-support migration 0022; do not deploy
-- until email ownership verification and the support account flow are reviewed.
create table public.support_receipt_outbox (
  ticket_id uuid primary key references public.support_tickets(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending','claimed','sent','failed','unknown','skipped')),
  attempts integer not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default clock_timestamp(),
  next_attempt_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz, claim_token uuid, finished_at timestamptz,
  error_code text check (length(error_code)<=80)
);
create index support_receipt_pending on public.support_receipt_outbox(created_at,ticket_id) where state='pending';
alter table public.support_receipt_outbox enable row level security;
revoke all on public.support_receipt_outbox from public,anon,authenticated,service_role;

create function public.enqueue_support_receipt() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
  if new.owner_id is not null then
    insert into public.support_receipt_outbox(ticket_id,owner_id) values(new.id,new.owner_id) on conflict(ticket_id) do nothing;
  end if;
  return new;
end $$;
create trigger enqueue_support_receipt after insert on public.support_tickets for each row execute function public.enqueue_support_receipt();

create function public.claim_support_receipt() returns jsonb language plpgsql security definer set search_path=pg_catalog,public,auth,pg_temp as $$
declare r public.support_receipt_outbox%rowtype; addr text; token uuid;
begin
  update public.support_receipt_outbox set state='unknown',finished_at=clock_timestamp(),error_code='lease_expired',claim_token=null where state='claimed' and claimed_at<clock_timestamp()-interval '5 minutes';
  loop
    select * into r from public.support_receipt_outbox where state='pending' and next_attempt_at<=clock_timestamp() order by created_at,ticket_id limit 1 for update skip locked;
    if not found then return null; end if;
    select u.email into addr from auth.users u join public.support_tickets t on t.owner_id=u.id where t.id=r.ticket_id and t.owner_id=r.owner_id;
    if addr is null or length(addr)>254 or addr !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
      update public.support_receipt_outbox set state='skipped',finished_at=clock_timestamp(),error_code='no_current_email' where ticket_id=r.ticket_id;
      continue;
    end if;
    token:=gen_random_uuid();
    update public.support_receipt_outbox set state='claimed',attempts=attempts+1,claimed_at=clock_timestamp(),claim_token=token where ticket_id=r.ticket_id;
    return jsonb_build_object('ticket_id',r.ticket_id,'claim_token',token,'email',addr);
  end loop;
end $$;

create function public.finish_support_receipt(p_ticket uuid,p_claim uuid,p_outcome text,p_code text) returns boolean language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare r public.support_receipt_outbox%rowtype; outcome text;
begin
  if p_outcome not in ('sent','failed','unknown','retry') or p_code is null or p_code !~ '^[a-z0-9_]{1,80}$' then raise exception 'INVALID_OUTCOME'; end if;
  select * into r from public.support_receipt_outbox where ticket_id=p_ticket for update;
  if not found or r.state<>'claimed' or r.claim_token is distinct from p_claim or p_claim is null then return false; end if;
  outcome:=case when p_outcome='retry' and r.attempts<5 then 'pending' when p_outcome='retry' then 'failed' else p_outcome end;
  update public.support_receipt_outbox set state=outcome,claim_token=null,finished_at=case when outcome='pending' then null else clock_timestamp() end,
    next_attempt_at=case when outcome='pending' then clock_timestamp()+interval '5 minutes' else next_attempt_at end,error_code=p_code where ticket_id=p_ticket;
  return true;
end $$;
revoke all on function public.enqueue_support_receipt(),public.claim_support_receipt(),public.finish_support_receipt(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.claim_support_receipt(),public.finish_support_receipt(uuid,uuid,text,text) to service_role;
notify pgrst, 'reload schema';
