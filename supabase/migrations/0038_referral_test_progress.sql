-- Isolated QA reporting only. Current status is not a durable qualification
-- event and this function never grants a reward. Revisit before live rollout.
create function public.program_owner_test_progress(p_shop_id uuid, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, auth, pg_temp as $$
declare v_total bigint; v_qualified bigint;
begin
  if not exists(select 1 from public.shops s where s.id=p_shop_id and s.owner_id=p_actor and s.kyc_status='approved' and s.status='active') then
    raise exception 'APPROVED_OWNER_REQUIRED' using errcode='P0001';
  end if;
  select count(*), count(*) filter (where s.kyc_status='approved' and u.last_sign_in_at is not null)
    into v_total, v_qualified
    from public.program_owner_attributions a
    join public.shops s on s.id=a.shop_id
    join auth.users u on u.id=s.owner_id
    where a.referring_shop_id=p_shop_id;
  return jsonb_build_object('attributed_shops',v_total,'currently_qualified_shops',v_qualified);
end $$;
revoke all on function public.program_owner_test_progress(uuid,uuid) from public, anon, authenticated;
grant execute on function public.program_owner_test_progress(uuid,uuid) to service_role;
