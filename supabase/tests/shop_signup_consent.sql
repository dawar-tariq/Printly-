-- Run on isolated QA after 0033–0036. Fixtures are rolled back.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid(); affiliate_id uuid := gen_random_uuid(); applicant_id uuid := gen_random_uuid();
  ref_shop uuid := gen_random_uuid(); new_shop uuid := gen_random_uuid(); payload jsonb; code text; result jsonb;
  prefix text := upper(translate(substr(replace(gen_random_uuid()::text,'-',''),1,7),'01','ZY'));
  revision constant text := '12e8420b25feb09e0cbe132260372b517562b69b:eedb6f134a7743712cf7c6e2102e00215aec5cb4';
begin
  insert into auth.users (id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values (owner_id,'authenticated','authenticated',owner_id::text||'@example.test',now(),'{}','{}',now(),now()),
    (affiliate_id,'authenticated','authenticated',affiliate_id::text||'@example.test',now(),'{}','{}',now(),now()),
    (applicant_id,'authenticated','authenticated',applicant_id::text||'@example.test',now(),'{}','{}',now(),now());
  perform set_config('printly.checked_shop_name', ref_shop::text, true);
  insert into public.shops(id,owner_id,slug,short_code,name,address,city,phone,kyc_status,status)
  values(ref_shop,owner_id,'consent-ref-'||ref_shop::text,prefix||'A','Consent test '||ref_shop::text,'','','','approved','active');
  code := public.program_register_affiliate(affiliate_id)->>'code';
  payload := jsonb_build_object('id',new_shop,'owner_id',applicant_id,'slug','consent-shop-'||new_shop::text,'short_code',prefix||'B','name','Consent test '||new_shop::text,'owner_name','QA','address','','city','','phone','');
  begin
    perform public.create_shop_application_with_consent(payload,'{}','[]','[]','[]',null,null,null);
    raise exception 'missing revision accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'POLICY_REVISION_CHANGED' then raise; end if; end;
  if exists(select 1 from public.shops where id=new_shop) then raise exception 'failed consent created shop'; end if;
  result := public.create_shop_application_with_consent(payload,'{}','[]','[]','[]',null,code,revision);
  if result->>'id' <> new_shop::text then raise exception 'bad result'; end if;
  if not exists(select 1 from public.shop_signup_consents c where c.shop_id=new_shop and c.owner_id=applicant_id and c.terms_revision=split_part(revision,':',1) and c.privacy_revision=split_part(revision,':',2) and c.accepted_at is not null) then raise exception 'consent missing'; end if;
  if not exists(select 1 from public.program_affiliate_attributions where shop_id=new_shop and affiliate_user_id=affiliate_id) then raise exception 'referral missing'; end if;
  if has_table_privilege('anon','public.shop_signup_consents','SELECT') or has_table_privilege('authenticated','public.shop_signup_consents','INSERT') or has_function_privilege('authenticated','public.create_shop_application_with_consent(jsonb,jsonb,jsonb,jsonb,jsonb,text,text,text)','execute') then raise exception 'unauthorized privilege'; end if;
end $$;
rollback;
