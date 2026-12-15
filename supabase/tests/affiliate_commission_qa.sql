-- Isolated QA only. Synthetic data and all rewards/payouts roll back.
begin;
do $$
declare admin_id uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid(); affiliate_id uuid:=gen_random_uuid(); shop_id uuid:=gen_random_uuid(); p1 uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid(); p3 uuid:=gen_random_uuid(); promo uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); r1 jsonb; r2 jsonb; summary jsonb; prefix text:=upper(translate(substr(replace(gen_random_uuid()::text,'-',''),1,7),'01','ZY')); rev constant text:='12e8420b25feb09e0cbe132260372b517562b69b:eedb6f134a7743712cf7c6e2102e00215aec5cb4';
begin
  insert into auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values(admin_id,'authenticated','authenticated',admin_id::text||'@example.test',now(),'{}','{}',now(),now()),
  (owner_id,'authenticated','authenticated',owner_id::text||'@example.test',now(),'{}','{}',now(),now()),
  (affiliate_id,'authenticated','authenticated',affiliate_id::text||'@example.test',now(),'{}','{}',now(),now());
  update public.profiles set role='admin' where id=admin_id;
  perform set_config('printly.checked_shop_name',shop_id::text,true);
  insert into public.shops(id,owner_id,slug,short_code,name,address,city,phone,kyc_status,status) values(shop_id,owner_id,'commission-test-'||shop_id,prefix||'A','Commission test '||shop_id,'','','','approved','active');
  perform public.program_register_affiliate_with_consent(affiliate_id,rev);
  insert into public.program_affiliate_attributions(shop_id,affiliate_user_id) values(shop_id,affiliate_id);
  insert into public.subscription_purchases(id,shop_id,requested_by,term,amount_paise,upi_id,payee_name,status,utr,submitted_at) values(p1,shop_id,owner_id,'monthly',10001,'test@upi','QA','submitted','QA-'||upper(replace(p1::text,'-','')),now());
  perform public.review_subscription_purchase(p1,admin_id,'approve','');
  perform public.review_subscription_purchase(p1,admin_id,'approve','');
  insert into public.subscription_purchases(id,shop_id,requested_by,term,amount_paise,upi_id,payee_name,status,utr,submitted_at) values(p2,shop_id,owner_id,'monthly',20000,'test@upi','QA','submitted','QA-'||upper(replace(p2::text,'-','')),now());
  perform public.review_subscription_purchase(p2,admin_id,'approve','');
  insert into public.subscription_promos(id,code,discount_type,discount_value,created_by,updated_by) values(promo,'QA'||upper(substr(replace(promo::text,'-',''),1,25)),'percent',100,admin_id,admin_id);
  insert into public.subscription_purchases(id,shop_id,requested_by,term,amount_paise,upi_id,payee_name,status,reviewed_at,period_start,period_end,base_amount_paise,discount_paise,promo_id,promo_code) values(p3,shop_id,owner_id,'monthly',0,null,null,'approved',now(),now(),now()+interval '1 month',10000,10000,promo,'QA'||upper(substr(replace(promo::text,'-',''),1,25)));
  if not exists(select 1 from public.program_affiliate_commissions where purchase_id=p3 and commission_paise=0) then raise exception 'free approval not recorded'; end if;
  if (select count(*) from public.program_affiliate_commissions where affiliate_user_id=affiliate_id)<>3 or (select sum(commission_paise) from public.program_affiliate_commissions where affiliate_user_id=affiliate_id)<>9000 then raise exception 'commission mismatch'; end if;
  begin perform public.program_record_affiliate_payout(owner_id,affiliate_id,100,'bank','QA-TEST-001','',req); raise exception 'non-admin accepted'; exception when sqlstate 'P0001' then if sqlerrm<>'ADMIN_REQUIRED' then raise; end if; end;
  begin perform public.program_record_affiliate_payout(admin_id,affiliate_id,9001,'bank','QA-TEST-001','',req); raise exception 'overpayment accepted'; exception when sqlstate 'P0001' then if sqlerrm<>'INSUFFICIENT_COMMISSION_BALANCE' then raise; end if; end;
  r1:=public.program_record_affiliate_payout(admin_id,affiliate_id,5000,'bank','QA-TEST-001','',req);
  r2:=public.program_record_affiliate_payout(admin_id,affiliate_id,5000,'bank','QA-TEST-001','',req);
  if r1<>r2 or (select count(*) from public.program_affiliate_payouts where affiliate_user_id=affiliate_id)<>1 then raise exception 'payout retry duplicated'; end if;
  summary:=public.program_affiliate_test_summary(affiliate_id);
  if (summary->>'referred_shops')::int<>1 or (summary->>'earned_paise')::int<>9000 or (summary->>'paid_paise')::int<>5000 then raise exception 'summary mismatch %',summary; end if;
  if has_function_privilege('authenticated','public.program_affiliate_test_summary(uuid)','execute') then raise exception 'unsafe summary privilege'; end if;
  begin update public.subscription_purchases set amount_paise=1 where id=p1; raise exception 'approved amount changed'; exception when sqlstate 'P0001' then if sqlerrm<>'APPROVED_PURCHASE_IMMUTABLE' then raise; end if; end;
  if has_table_privilege('authenticated','public.program_affiliate_commissions','SELECT') or has_table_privilege('service_role','public.program_affiliate_payouts','INSERT') then raise exception 'unsafe privileges'; end if;
end $$;
rollback;
