-- Read-only isolated QA dashboard. Caller must derive actor from a verified
-- server session. No client can invoke this function directly.
create function public.program_affiliate_test_summary(p_actor uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare v_result jsonb;
begin
  select jsonb_build_object(
    'code', a.referral_code, 'status', a.status,
    'referred_shops', (select count(*) from public.program_affiliate_attributions r where r.affiliate_user_id=a.user_id),
    'earned_paise', (select coalesce(sum(c.commission_paise),0) from public.program_affiliate_commissions c where c.affiliate_user_id=a.user_id),
    'paid_paise', (select coalesce(sum(p.amount_paise),0) from public.program_affiliate_payouts p where p.affiliate_user_id=a.user_id)
  ) into v_result from public.program_affiliates a where a.user_id=p_actor;
  if v_result is null then raise exception 'AFFILIATE_NOT_FOUND' using errcode='P0001'; end if;
  return v_result;
end $$;
revoke all on function public.program_affiliate_test_summary(uuid) from public,anon,authenticated;
grant execute on function public.program_affiliate_test_summary(uuid) to service_role;
