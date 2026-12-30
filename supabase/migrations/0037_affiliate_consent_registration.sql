-- QA-only registration building block. This does not enable the programme or
-- implement earnings or payouts. The caller must derive p_actor from a verified
-- server session and must check explicit consent before calling this RPC.
create table public.program_affiliate_consents (
  user_id uuid primary key references public.program_affiliates(user_id) on delete restrict,
  terms_revision text not null,
  privacy_revision text not null,
  accepted_at timestamptz not null default clock_timestamp()
);
alter table public.program_affiliate_consents enable row level security;
revoke all on public.program_affiliate_consents from public, anon, authenticated;
grant select on public.program_affiliate_consents to service_role;

create function public.program_register_affiliate_with_consent(p_actor uuid, p_policy_revision text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_result jsonb;
begin
  if p_policy_revision is distinct from '12e8420b25feb09e0cbe132260372b517562b69b:eedb6f134a7743712cf7c6e2102e00215aec5cb4' then
    raise exception 'POLICY_REVISION_CHANGED' using errcode = 'P0001';
  end if;
  v_result := public.program_register_affiliate(p_actor);
  insert into public.program_affiliate_consents(user_id, terms_revision, privacy_revision)
  values (p_actor, '12e8420b25feb09e0cbe132260372b517562b69b', 'eedb6f134a7743712cf7c6e2102e00215aec5cb4')
  on conflict (user_id) do nothing;
  return v_result;
end $$;
revoke all on function public.program_register_affiliate_with_consent(uuid,text) from public, anon, authenticated;
grant execute on function public.program_register_affiliate_with_consent(uuid,text) to service_role;
-- Only the wrapper may invoke the original privileged function.
revoke execute on function public.program_register_affiliate(uuid) from service_role;
