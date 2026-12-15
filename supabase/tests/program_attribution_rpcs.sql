-- Run only against isolated QA after migrations 0033, 0034 and 0035.
-- All fixtures and side effects are rolled back.
begin;
do $$
declare
  a uuid := gen_random_uuid(); o uuid := gen_random_uuid(); n uuid := gen_random_uuid(); n2 uuid := gen_random_uuid(); unverified uuid := gen_random_uuid();
  referred uuid := gen_random_uuid(); referred2 uuid := gen_random_uuid(); refshop uuid := gen_random_uuid();
  ac text; oc text; result jsonb; payload jsonb; payload2 jsonb;
  prefix text := upper(translate(substr(replace(gen_random_uuid()::text, '-', ''), 1, 7), '01', 'ZY'));
begin
  insert into auth.users (id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values (a,'authenticated','authenticated',a::text||'@example.test',now(),'{}','{}',now(),now()),
    (o,'authenticated','authenticated',o::text||'@example.test',now(),'{}','{}',now(),now()),
    (n,'authenticated','authenticated',n::text||'@example.test',now(),'{}','{}',now(),now()),
    (n2,'authenticated','authenticated',n2::text||'@example.test',now(),'{}','{}',now(),now()),
    (unverified,'authenticated','authenticated',unverified::text||'@example.test',null,'{}','{}',now(),now());
  begin perform public.program_register_affiliate(unverified); raise exception 'unverified affiliate accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'VERIFIED_ACCOUNT_REQUIRED' then raise; end if; end;
  perform set_config('printly.checked_shop_name',refshop::text,true);
  insert into public.shops(id,owner_id,slug,short_code,name,address,city,phone,kyc_status,status)
    values(refshop,o,'qa-ref-'||refshop::text,prefix||'A','QA Ref '||refshop::text,'','','','approved','active');
  ac := public.program_register_affiliate(a)->>'code';
  oc := public.program_owner_code(refshop,o);
  if ac is null or oc is null or public.program_register_affiliate(a)->>'code' <> ac or public.program_owner_code(refshop,o) <> oc then raise exception 'code generation or retry failed'; end if;
  begin perform public.program_owner_code(refshop,n); raise exception 'wrong owner accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'APPROVED_OWNER_REQUIRED' then raise; end if; end;
  payload := jsonb_build_object('id',referred,'owner_id',n,'slug','qa-'||referred::text,'short_code',prefix||'B','name','QA '||referred::text,'owner_name','QA','address','','city','','phone','');
  payload2 := jsonb_build_object('id',referred2,'owner_id',n2,'slug','qa-'||referred2::text,'short_code',prefix||'C','name','QA '||referred2::text,'owner_name','QA','address','','city','','phone','');
  begin
    perform public.program_create_shop_application_single(payload,'{}','[]','[]','[]',null,'INVALIDCODE0');
    raise exception 'unknown code accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'INVALID_REFERRAL_CODE' then raise; end if; end;
  begin perform public.program_create_shop_application_single(jsonb_set(payload,'{owner_id}',to_jsonb(a)),'{}','[]','[]','[]',null,ac); raise exception 'self affiliate accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'SELF_REFERRAL' then raise; end if; end;
  begin perform public.program_create_shop_application_single(jsonb_set(payload,'{owner_id}',to_jsonb(o)),'{}','[]','[]','[]',null,oc); raise exception 'self owner accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'SELF_REFERRAL' then raise; end if; end;
  update public.program_affiliates set status='suspended' where user_id=a;
  begin perform public.program_create_shop_application_single(payload,'{}','[]','[]','[]',null,ac); raise exception 'suspended affiliate accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'INVALID_AFFILIATE_CODE' then raise; end if; end;
  update public.program_affiliates set status='active' where user_id=a;
  begin perform public.program_create_shop_application_single(jsonb_set(payload,'{name}',to_jsonb('QA Ref '||refshop::text)),'{}','[]','[]','[]',null,ac); raise exception 'duplicate shop accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'DUPLICATE_NAME_PROOF_REQUIRED' then raise; end if; end;
  if exists(select 1 from public.shops where id=referred) then raise exception 'failed application left a shop'; end if;
  update public.program_owner_codes set referral_code=ac where shop_id=refshop;
  begin
    perform public.program_create_shop_application_single(payload,'{}','[]','[]','[]',null,ac);
    raise exception 'ambiguous code accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'INVALID_REFERRAL_CODE' then raise; end if; end;
  update public.program_owner_codes set referral_code=oc where shop_id=refshop;
  result := public.program_create_shop_application_single(payload,'{}','[]','[]','[]',null,ac);
  if result->>'id' <> referred::text or not exists(select 1 from public.program_affiliate_attributions where shop_id=referred and affiliate_user_id=a) then raise exception 'affiliate attribution failed'; end if;
  begin
    insert into public.program_owner_attributions(shop_id,referring_shop_id) values(referred,refshop);
    raise exception 'dual attribution accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'MULTIPLE_REFERRERS' then raise; end if; end;
  result := public.program_create_shop_application_single(payload2,'{}','[]','[]','[]',null,oc);
  if result->>'id' <> referred2::text or not exists(select 1 from public.program_owner_attributions where shop_id=referred2 and referring_shop_id=refshop) then raise exception 'owner attribution failed'; end if;
  begin
    insert into public.program_affiliate_attributions(shop_id,affiliate_user_id) values(referred2,a);
    raise exception 'dual attribution accepted';
  exception when sqlstate 'P0001' then if sqlerrm <> 'MULTIPLE_REFERRERS' then raise; end if; end;
  if has_function_privilege('service_role','public.program_create_shop_application(jsonb,jsonb,jsonb,jsonb,jsonb,text,text,text)','execute') or has_function_privilege('authenticated','public.program_create_shop_application_single(jsonb,jsonb,jsonb,jsonb,jsonb,text,text)','execute') then raise exception 'unexpected execute privilege'; end if;
end $$;
rollback;
