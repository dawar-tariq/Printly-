-- Run after 0037 on an isolated database only. All fixtures roll back.
begin;
do $$
declare uid uuid := gen_random_uuid(); unverified uuid := gen_random_uuid(); r1 jsonb; r2 jsonb;
  rev constant text := '12e8420b25feb09e0cbe132260372b517562b69b:eedb6f134a7743712cf7c6e2102e00215aec5cb4';
begin
  insert into auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(uid,'authenticated','authenticated',uid::text||'@example.test',now(),'{}','{}',now(),now()),
        (unverified,'authenticated','authenticated',unverified::text||'@example.test',null,'{}','{}',now(),now());
  begin
    perform public.program_register_affiliate_with_consent(uid,null);
    raise exception 'missing revision accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'POLICY_REVISION_CHANGED' then raise; end if; end;
  begin
    perform public.program_register_affiliate_with_consent(unverified,rev);
    raise exception 'unverified accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'VERIFIED_ACCOUNT_REQUIRED' then raise; end if; end;
  if exists(select 1 from public.program_affiliates where user_id in (uid,unverified)) then raise exception 'failed registration persisted'; end if;
  r1 := public.program_register_affiliate_with_consent(uid,rev);
  r2 := public.program_register_affiliate_with_consent(uid,rev);
  if r1->>'code' is null or r1<>r2 or not exists(select 1 from public.program_affiliate_consents where user_id=uid and terms_revision=split_part(rev,':',1) and privacy_revision=split_part(rev,':',2)) then raise exception 'registration or consent mismatch'; end if;
  if has_function_privilege('service_role','public.program_register_affiliate(uuid)','execute') or has_function_privilege('authenticated','public.program_register_affiliate_with_consent(uuid,text)','execute') or has_table_privilege('authenticated','public.program_affiliate_consents','SELECT') then raise exception 'privilege failure'; end if;
end $$;
rollback;
