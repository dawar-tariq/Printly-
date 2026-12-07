-- ISOLATED QA ONLY. Queue foundation; no printer is contacted by this migration.
-- Explicit opt-in is required and starts disabled for every shop.
create table public.qa_auto_print_settings (
 shop_id uuid primary key references public.shops(id) on delete restrict,
 enabled boolean not null default false,
 updated_at timestamptz not null default now()
);
create table public.qa_auto_print_jobs (
 id uuid primary key default gen_random_uuid(),
 shop_id uuid not null references public.shops(id) on delete restrict,
 order_id uuid not null references public.orders(id) on delete restrict,
 item_id uuid not null references public.order_items(id) on delete restrict,
 file_id uuid not null references public.order_files(id) on delete restrict,
 copies integer not null check (copies between 1 and 100),
 paper_size text not null check (paper_size in ('A4','A3','A5','Legal')),
 color text not null check (color in ('bw','color')),
 sides text not null check (sides in ('single','duplex')),
 state text not null default 'pending' check (state in ('pending','claimed','submitted','needs_review')),
 claim_id uuid,
 claimed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(order_id,item_id),
 check ((state='pending' and claim_id is null and claimed_at is null) or
        (state in ('claimed','submitted','needs_review') and claim_id is not null and claimed_at is not null))
);
create unique index qa_auto_print_claim_unique on public.qa_auto_print_jobs(claim_id) where claim_id is not null;
alter table public.qa_auto_print_settings enable row level security;
alter table public.qa_auto_print_jobs enable row level security;
revoke all on public.qa_auto_print_settings,public.qa_auto_print_jobs from public,anon,authenticated,service_role;

-- Runs only on the verified test-gateway transition, in the same transaction
-- as payment confirmation. Unsupported items are deliberately not dispatched.
create function public.enqueue_qa_auto_print() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if new.status='queued' and new.payment_status='confirmed' and
    (old.status is distinct from new.status or old.payment_status is distinct from new.payment_status) and
    exists(select 1 from public.qa_auto_print_settings s where s.shop_id=new.shop_id and s.enabled) and
    exists(select 1 from public.razorpay_test_customer_orders g where g.order_id=new.id and g.state='paid') then
   insert into public.qa_auto_print_jobs(shop_id,order_id,item_id,file_id,copies,paper_size,color,sides)
   select new.shop_id,new.id,i.id,f.id,i.copies,i.paper_size::text,i.color::text,i.sides::text
   from public.order_items i join public.order_files f on f.id=i.file_id and f.order_id=new.id and f.shop_id=new.shop_id
   where i.order_id=new.id and i.service='print' and f.mime='application/pdf' and i.copies between 1 and 100
     and i.paper_gsm=80 and i.binding='none' and not i.lamination and coalesce(i.option,'')=''
   on conflict(order_id,item_id) do nothing;
 end if;
 return new;
end $$;
create trigger enqueue_qa_auto_print after update on public.orders for each row execute function public.enqueue_qa_auto_print();

-- A claim is never automatically reissued: after a crash the printer may have
-- received the job. A future authenticated agent must explicitly report it and
-- an operator must resolve uncertain outcomes before a repeat can be allowed.
create function public.claim_qa_auto_print_job(p_shop_id uuid,p_claim_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare job public.qa_auto_print_jobs%rowtype;
begin
 if p_shop_id is null or p_claim_id is null or not exists(select 1 from public.qa_auto_print_settings where shop_id=p_shop_id and enabled) then return null; end if;
 select * into job from public.qa_auto_print_jobs where shop_id=p_shop_id and claim_id=p_claim_id;
 if found then return to_jsonb(job); end if;
 select * into job from public.qa_auto_print_jobs where shop_id=p_shop_id and state='pending' order by created_at,id for update skip locked limit 1;
 if not found then return null; end if;
 update public.qa_auto_print_jobs set state='claimed',claim_id=p_claim_id,claimed_at=now(),updated_at=now() where id=job.id returning * into job;
 return to_jsonb(job);
end $$;
create function public.finish_qa_auto_print_claim(p_shop_id uuid,p_job_id uuid,p_claim_id uuid,p_outcome text) returns boolean
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if p_outcome not in ('submitted','needs_review') or p_outcome is null then raise exception 'INVALID_OUTCOME'; end if;
 update public.qa_auto_print_jobs set state=p_outcome,updated_at=now() where id=p_job_id and shop_id=p_shop_id and claim_id=p_claim_id and state='claimed';
 return found;
end $$;
revoke all on function public.enqueue_qa_auto_print(), public.claim_qa_auto_print_job(uuid,uuid), public.finish_qa_auto_print_claim(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.claim_qa_auto_print_job(uuid,uuid),public.finish_qa_auto_print_claim(uuid,uuid,uuid,text) to service_role;
