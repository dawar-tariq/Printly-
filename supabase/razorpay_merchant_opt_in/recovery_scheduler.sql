-- ISOLATED QA ONLY. Apply after all other opt-in scripts.
-- First provision an independent >=32-character random token in Vercel as the
-- sensitive PRINTLY_MERCHANT_RECONCILE_SECRET and in Supabase Vault under
-- printly_merchant_test_reconcile. Values must match; never commit either value.
-- Do not apply to production. This schedules QA-only network calls every minute.
begin;
create extension if not exists pg_net with schema extensions;
create function public.dispatch_merchant_test_recovery() returns bigint
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare token text; request_id bigint;
begin
 select decrypted_secret into strict token from vault.decrypted_secrets where name='printly_merchant_test_reconcile';
 if length(token)<32 then raise exception 'RECOVERY_NOT_CONFIGURED'; end if;
 select net.http_post(
  url:='https://printly-native-test.vercel.app/api/razorpay-test/reconcile',
  headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token),
  body:='{}'::jsonb,timeout_milliseconds:=55000
 ) into request_id;
 return request_id;
end $$;
revoke all on function public.dispatch_merchant_test_recovery() from public,anon,authenticated,service_role;
select cron.schedule('printly-merchant-test-recovery','* * * * *','select public.dispatch_merchant_test_recovery();');
commit;
-- Inspect cron.job_run_details and net._http_response for delivery status.
-- Do not select/log headers, Vault values, or decrypted credentials.
-- To stop new scheduled attempts (does not change any payment records):
-- select cron.unschedule('printly-merchant-test-recovery');
