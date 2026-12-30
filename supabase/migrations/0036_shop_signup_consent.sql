-- Shop applications must record consent alongside the shop creation transaction.
-- The version identifiers are Git blob hashes of the legal-page source at this
-- rollout. Bump both the database and application constants when policies change.
create table public.shop_signup_consents (
  shop_id uuid primary key references public.shops(id) on delete restrict,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  terms_revision text not null,
  privacy_revision text not null,
  accepted_at timestamptz not null default clock_timestamp(),
  source text not null default 'shop_application' check (source = 'shop_application')
);
alter table public.shop_signup_consents enable row level security;
revoke all on public.shop_signup_consents from public, anon, authenticated;
grant select on public.shop_signup_consents to service_role;

create or replace function public.create_shop_application_with_consent(
  p_shop jsonb, p_onboarding jsonb, p_services jsonb, p_rates jsonb,
  p_inventory jsonb, p_photo_path text, p_referral_code text, p_policy_revision text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_shop uuid := (p_shop->>'id')::uuid;
  v_owner uuid := (p_shop->>'owner_id')::uuid;
  v_result jsonb;
begin
  if p_policy_revision is distinct from '12e8420b25feb09e0cbe132260372b517562b69b:eedb6f134a7743712cf7c6e2102e00215aec5cb4' then
    raise exception 'POLICY_REVISION_CHANGED' using errcode = 'P0001';
  end if;
  if p_referral_code is null then
    v_result := public.create_shop_application(p_shop, p_onboarding, p_services, p_rates, p_inventory, p_photo_path);
  else
    -- Test-only programme integration; production rejects referral input before
    -- invoking this function and does not require the programme RPC to exist.
    v_result := public.program_create_shop_application_single(p_shop, p_onboarding, p_services, p_rates, p_inventory, p_photo_path, p_referral_code);
  end if;
  insert into public.shop_signup_consents(shop_id, owner_id, terms_revision, privacy_revision)
    values(v_shop, v_owner, '12e8420b25feb09e0cbe132260372b517562b69b', 'eedb6f134a7743712cf7c6e2102e00215aec5cb4');
  return v_result;
end $$;
revoke all on function public.create_shop_application_with_consent(jsonb,jsonb,jsonb,jsonb,jsonb,text,text,text) from public, anon, authenticated;
grant execute on function public.create_shop_application_with_consent(jsonb,jsonb,jsonb,jsonb,jsonb,text,text,text) to service_role;
