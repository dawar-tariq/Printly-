-- Run only against the isolated QA database after migrations 0033 and 0034.
-- All synthetic records and side effects are rolled back.
begin;
do $$
declare
  a uuid := gen_random_uuid(); o uuid := gen_random_uuid(); n uuid := gen_random_uuid(); unverified uuid := gen_random_uuid();
  referred uuid := gen_random_uuid(); refshop uuid := gen_random_uuid();
  ac text; oc text; result jsonb; payload jsonb;
  prefix text := upper(translate(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8), '01', 'ZY'));
begin
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (a,'authenticated','authenticated',a::text||'@example.test',now(),'{}','{}',now(),now()),
         (o,'authenticated','authenticated',o::text||'@example.test',now(),'{}','{}',now(),now()),
         (n,'authenticated','authenticated',n::text||'@example.test',now(),'{}','{}',now(),now()),
         (unverified,'authenticated','authenticated',unverified::text||'@example.test',null,'{}','{}',now(),now());
  begin
    perform public.program_register_affiliate(unverified);
    raise exception 'unverified affiliate accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'VERIFIED_ACCOUNT_REQUIRED' then raise; end if;
  end;
  perform set_config('printly.checked_shop_name', refshop::text, true);
  insert into public.shops (id,owner_id,slug,short_code,name,address,city,phone,kyc_status,status)
    values (refshop,o,'qa-ref-'||refshop::text,prefix,'QA Ref '||refshop::text,'','','','approved','active');
  ac := public.program_register_affiliate(a)->>'code';
  if ac is null or ac !~ '^[A-Z0-9]{12,32}$' or public.program_register_affiliate(a)->>'code' <> ac then raise exception 'affiliate registration failed'; end if;
  oc := public.program_owner_code(refshop,o);
  if oc is null or public.program_owner_code(refshop,o) <> oc then raise exception 'owner code retry failed'; end if;
  begin
    perform public.program_owner_code(refshop,n);
    raise exception 'wrong owner accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'APPROVED_OWNER_REQUIRED' then raise; end if;
  end;
  payload := jsonb_build_object('id',referred,'owner_id',n,'slug','qa-new-'||referred::text,'short_code',prefix||'A','name','QA New '||referred::text,'owner_name','QA','address','','city','','phone','');
  begin
    perform public.program_create_shop_application(payload,'{}','[]','[]','[]',null,'INVALIDCODE0',oc);
    raise exception 'invalid code accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'INVALID_AFFILIATE_CODE' then raise; end if;
  end;
  if exists(select 1 from public.shops where id=referred) then raise exception 'invalid code created shop'; end if;
  begin
    perform public.program_create_shop_application(jsonb_set(payload,'{owner_id}',to_jsonb(a)),'{}','[]','[]','[]',null,ac,null);
    raise exception 'self affiliate accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'SELF_REFERRAL' then raise; end if;
  end;
  begin
    perform public.program_create_shop_application(jsonb_set(payload,'{owner_id}',to_jsonb(o)),'{}','[]','[]','[]',null,null,oc);
    raise exception 'self owner accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'SELF_REFERRAL' then raise; end if;
  end;
  update public.program_affiliates set status='suspended' where user_id=a;
  begin
    perform public.program_create_shop_application(payload,'{}','[]','[]','[]',null,ac,oc);
    raise exception 'suspended affiliate accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'INVALID_AFFILIATE_CODE' then raise; end if;
  end;
  update public.program_affiliates set status='active' where user_id=a;
  begin
    perform public.program_create_shop_application(jsonb_set(payload,'{name}',to_jsonb('QA Ref '||refshop::text)),'{}','[]','[]','[]',null,ac,oc);
    raise exception 'duplicate name accepted';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'DUPLICATE_NAME_PROOF_REQUIRED' then raise; end if;
  end;
  if exists(select 1 from public.shops where id=referred) or exists(select 1 from public.program_affiliate_attributions where shop_id=referred) then raise exception 'failed signup left records'; end if;
  result := public.program_create_shop_application(payload,'{}','[]','[]','[]',null,ac,oc);
  if result->>'id' <> referred::text then raise exception 'wrong application result'; end if;
  if not exists(select 1 from public.program_affiliate_attributions where shop_id=referred and affiliate_user_id=a) then raise exception 'missing affiliate attribution'; end if;
  if not exists(select 1 from public.program_owner_attributions where shop_id=referred and referring_shop_id=refshop) then raise exception 'missing owner attribution'; end if;
  if has_function_privilege('anon','public.program_register_affiliate(uuid)','execute') or has_function_privilege('authenticated','public.program_create_shop_application(jsonb,jsonb,jsonb,jsonb,jsonb,text,text,text)','execute') then raise exception 'client execute privilege'; end if;
end $$;
rollback;
