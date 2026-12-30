-- Inert QA programme: enforce at most one programme attribution per shop,
-- including privileged direct inserts and concurrent requests. Do not activate
-- financial rewards until commission, grant and payout processing is complete.
do $$
begin
  if exists (select 1 from public.program_affiliate_attributions a join public.program_owner_attributions o using (shop_id)) then
    raise exception 'DUAL_ATTRIBUTIONS_REQUIRE_REVIEW';
  end if;
end $$;

create or replace function public.program_guard_single_attribution()
returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  -- Both tables serialize on the same shop row. Never reassign an attribution.
  if tg_op = 'UPDATE' then raise exception 'ATTRIBUTION_IMMUTABLE' using errcode = 'P0001'; end if;
  perform 1 from public.shops where id = new.shop_id for update;
  if not found then raise exception 'SHOP_NOT_FOUND' using errcode = 'P0001'; end if;
  if tg_table_name = 'program_affiliate_attributions' then
    if exists(select 1 from public.program_owner_attributions where shop_id = new.shop_id) then
      raise exception 'MULTIPLE_REFERRERS' using errcode = 'P0001';
    end if;
  else
    if exists(select 1 from public.program_affiliate_attributions where shop_id = new.shop_id) then
      raise exception 'MULTIPLE_REFERRERS' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.program_guard_single_attribution() from public, anon, authenticated;
create trigger program_one_affiliate_attribution before insert or update on public.program_affiliate_attributions
  for each row execute function public.program_guard_single_attribution();
create trigger program_one_owner_attribution before insert or update on public.program_owner_attributions
  for each row execute function public.program_guard_single_attribution();

-- Existing two-code entry point must not be callable by the service role.
-- It remains available to the owner of this security-definer wrapper only.
revoke execute on function public.program_create_shop_application(jsonb,jsonb,jsonb,jsonb,jsonb,text,text,text) from service_role;

create or replace function public.program_create_shop_application_single(
  p_shop jsonb, p_onboarding jsonb, p_services jsonb, p_rates jsonb,
  p_inventory jsonb, p_photo_path text, p_referral_code text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_affiliate boolean; v_owner boolean;
begin
  if p_referral_code is null or p_referral_code !~ '^[A-Z0-9]{12,32}$' then
    raise exception 'INVALID_REFERRAL_CODE' using errcode = 'P0001';
  end if;
  -- Count both namespaces even for suspended/disabled accounts. An ambiguous
  -- code is rejected rather than assigning it to the wrong recipient.
  select exists(select 1 from public.program_affiliates where referral_code = p_referral_code),
         exists(select 1 from public.program_owner_codes where referral_code = p_referral_code)
    into v_affiliate, v_owner;
  if v_affiliate = v_owner then raise exception 'INVALID_REFERRAL_CODE' using errcode = 'P0001'; end if;
  return public.program_create_shop_application(p_shop, p_onboarding, p_services, p_rates, p_inventory, p_photo_path,
    case when v_affiliate then p_referral_code else null end,
    case when v_owner then p_referral_code else null end);
end $$;
revoke all on function public.program_create_shop_application_single(jsonb,jsonb,jsonb,jsonb,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.program_create_shop_application_single(jsonb,jsonb,jsonb,jsonb,jsonb,text,text) to service_role;
