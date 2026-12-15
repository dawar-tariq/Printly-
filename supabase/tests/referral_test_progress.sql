-- Run on isolated QA only; all fixtures are rolled back.
begin;
do $$
declare ref_owner uuid:=gen_random_uuid(); a_owner uuid:=gen_random_uuid(); b_owner uuid:=gen_random_uuid(); ref_shop uuid:=gen_random_uuid(); a_shop uuid:=gen_random_uuid(); b_shop uuid:=gen_random_uuid(); result jsonb; prefix text:=upper(translate(substr(replace(gen_random_uuid()::text,'-',''),1,7),'01','ZY'));
begin
  insert into auth.users(id,aud,role,email,email_confirmed_at,last_sign_in_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(ref_owner,'authenticated','authenticated',ref_owner::text||'@example.test',now(),now(),'{}','{}',now(),now()),
        (a_owner,'authenticated','authenticated',a_owner::text||'@example.test',now(),now(),'{}','{}',now(),now()),
        (b_owner,'authenticated','authenticated',b_owner::text||'@example.test',now(),null,'{}','{}',now(),now());
  perform set_config('printly.checked_shop_name',ref_shop::text,true);
  insert into public.shops(id,owner_id,slug,short_code,name,address,city,phone,kyc_status,status) values(ref_shop,ref_owner,'test-'||ref_shop,prefix||'A','Test '||ref_shop,'','','','approved','active');
  perform set_config('printly.checked_shop_name',a_shop::text,true);
  insert into public.shops(id,owner_id,slug,short_code,name,address,city,phone,kyc_status,status) values(a_shop,a_owner,'test-'||a_shop,prefix||'B','Test '||a_shop,'','','','approved','active');
  perform set_config('printly.checked_shop_name',b_shop::text,true);
  insert into public.shops(id,owner_id,slug,short_code,name,address,city,phone,kyc_status,status) values(b_shop,b_owner,'test-'||b_shop,prefix||'C','Test '||b_shop,'','','','approved','active');
  perform public.program_owner_code(ref_shop,ref_owner);
  insert into public.program_owner_attributions(shop_id,referring_shop_id) values(a_shop,ref_shop),(b_shop,ref_shop);
  result:=public.program_owner_test_progress(ref_shop,ref_owner);
  if result <> '{"attributed_shops":2,"currently_qualified_shops":1}'::jsonb then raise exception 'incorrect counts %',result; end if;
  begin perform public.program_owner_test_progress(ref_shop,a_owner); raise exception 'unauthorized access'; exception when sqlstate 'P0001' then if sqlerrm <> 'APPROVED_OWNER_REQUIRED' then raise; end if; end;
  if has_function_privilege('authenticated','public.program_owner_test_progress(uuid,uuid)','execute') then raise exception 'unsafe grant'; end if;
end $$;
rollback;
