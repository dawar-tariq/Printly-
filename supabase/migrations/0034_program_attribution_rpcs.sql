-- QA-only, not wired to public signup. Trusted application servers must derive
-- p_actor from a verified session, never from request JSON. These functions do
-- not calculate rewards, commissions or payouts.

create or replace function public.program_register_affiliate(p_actor uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_code text; v_status text; v_attempt integer;
begin
  if p_actor is null or not exists (
    select 1 from auth.users u where u.id = p_actor and u.email is not null
      and u.email_confirmed_at is not null and coalesce(u.is_anonymous, false) = false
      and (u.banned_until is null or u.banned_until < now())
  ) then raise exception 'VERIFIED_ACCOUNT_REQUIRED' using errcode = 'P0001'; end if;
  select a.referral_code, a.status into v_code, v_status from public.program_affiliates a where a.user_id = p_actor;
  if found then return jsonb_build_object('code', v_code, 'status', v_status); end if;
  for v_attempt in 1..5 loop
    v_code := upper(encode(extensions.gen_random_bytes(12), 'hex'));
    begin
      insert into public.program_affiliates(user_id, referral_code) values (p_actor, v_code)
        on conflict (user_id) do nothing;
      select a.referral_code, a.status into v_code, v_status from public.program_affiliates a where a.user_id = p_actor;
      return jsonb_build_object('code', v_code, 'status', v_status);
    exception when unique_violation then null;
    end;
  end loop;
  raise exception 'CODE_GENERATION_FAILED' using errcode = 'P0001';
end $$;

create or replace function public.program_owner_code(p_shop_id uuid, p_actor uuid)
returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_code text; v_attempt integer;
begin
  perform 1 from public.shops s where s.id = p_shop_id and s.owner_id = p_actor
    and s.kyc_status = 'approved' and s.status = 'active' for update;
  if not found then raise exception 'APPROVED_OWNER_REQUIRED' using errcode = 'P0001'; end if;
  select c.referral_code into v_code from public.program_owner_codes c where c.shop_id = p_shop_id;
  if found then return v_code; end if;
  for v_attempt in 1..5 loop
    v_code := upper(encode(extensions.gen_random_bytes(12), 'hex'));
    begin
      insert into public.program_owner_codes(shop_id, referral_code) values (p_shop_id, v_code);
      return v_code;
    exception when unique_violation then null;
    end;
  end loop;
  raise exception 'CODE_GENERATION_FAILED' using errcode = 'P0001';
end $$;

-- The original application RPC and both attribution inserts share one database
-- transaction. Unknown or suspended codes fail closed; no attribution can be
-- silently moved to a different person on retry. Auth creation remains outside
-- this transaction, so the calling route must implement safe uncertain-outcome
-- handling before this wrapper is used.
create or replace function public.program_create_shop_application(
  p_shop jsonb, p_onboarding jsonb, p_services jsonb, p_rates jsonb,
  p_inventory jsonb, p_photo_path text, p_affiliate_code text, p_owner_code text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_owner uuid := (p_shop->>'owner_id')::uuid;
  v_shop uuid := (p_shop->>'id')::uuid;
  v_affiliate uuid; v_referring_shop uuid; v_referring_owner uuid; v_result jsonb;
begin
  if v_owner is null or v_shop is null then raise exception 'INVALID_APPLICATION' using errcode = 'P0001'; end if;
  if p_affiliate_code is not null then
    if p_affiliate_code !~ '^[A-Z0-9]{12,32}$' then raise exception 'INVALID_AFFILIATE_CODE' using errcode = 'P0001'; end if;
    select a.user_id into v_affiliate from public.program_affiliates a
      where a.referral_code = p_affiliate_code and a.status = 'active' for share;
    if not found then raise exception 'INVALID_AFFILIATE_CODE' using errcode = 'P0001'; end if;
    if v_affiliate = v_owner then raise exception 'SELF_REFERRAL' using errcode = 'P0001'; end if;
  end if;
  if p_owner_code is not null then
    if p_owner_code !~ '^[A-Z0-9]{12,32}$' then raise exception 'INVALID_OWNER_CODE' using errcode = 'P0001'; end if;
    select s.id, s.owner_id into v_referring_shop, v_referring_owner
      from public.program_owner_codes c join public.shops s on s.id = c.shop_id
      where c.referral_code = p_owner_code and s.kyc_status = 'approved' and s.status = 'active' for share of s;
    if not found then raise exception 'INVALID_OWNER_CODE' using errcode = 'P0001'; end if;
    if v_referring_shop = v_shop or v_referring_owner = v_owner then raise exception 'SELF_REFERRAL' using errcode = 'P0001'; end if;
  end if;
  v_result := public.create_shop_application(p_shop, p_onboarding, p_services, p_rates, p_inventory, p_photo_path);
  if v_affiliate is not null then
    insert into public.program_affiliate_attributions(shop_id, affiliate_user_id) values (v_shop, v_affiliate);
  end if;
  if v_referring_shop is not null then
    insert into public.program_owner_attributions(shop_id, referring_shop_id) values (v_shop, v_referring_shop);
  end if;
  return v_result;
end $$;

revoke all on function public.program_register_affiliate(uuid) from public, anon, authenticated;
revoke all on function public.program_owner_code(uuid, uuid) from public, anon, authenticated;
revoke all on function public.program_create_shop_application(jsonb,jsonb,jsonb,jsonb,jsonb,text,text,text) from public, anon, authenticated;
grant execute on function public.program_register_affiliate(uuid) to service_role;
grant execute on function public.program_owner_code(uuid, uuid) to service_role;
grant execute on function public.program_create_shop_application(jsonb,jsonb,jsonb,jsonb,jsonb,text,text,text) to service_role;
