import {timingSafeEqual} from 'node:crypto';
import {jsonError,jsonOk} from '@/lib/api';
import {createAdminSupabase} from '@/lib/supabase';
import {merchantTestCheckoutEnabled,settleMerchantContext} from '@/lib/razorpay-merchant/checkout';
import {processInbox} from '@/lib/razorpay-merchant/webhook';
export const runtime='nodejs';
export const maxDuration=60;
// Internal scheduler only. No public cron configuration / live rollout.
export async function POST(req:Request){
 if(!merchantTestCheckoutEnabled())return jsonError(404,'unavailable','Unavailable.');
 const secret=process.env.PRINTLY_MERCHANT_RECONCILE_SECRET??'',expected=Buffer.from(`Bearer ${secret}`),actual=Buffer.from(req.headers.get('authorization')??'');
 if(secret.length<32||actual.length!==expected.length||!timingSafeEqual(actual,expected))return jsonError(403,'forbidden','Forbidden.');
 try{
  const admin=createAdminSupabase();
  const rows=await admin.from('merchant_test_webhook_inbox').select('version,event_id,gateway_order_id,attempts').eq('processed',false).order('last_attempt_at',{ascending:true,nullsFirst:true}).limit(5);
  if(rows.error)return jsonError(503,'pending','Retry later.');
  const batch=await admin.rpc('claim_merchant_test_recovery_batch');
  if(batch.error)return jsonError(503,'pending','Retry later.');
  const [settled,restored]=await Promise.all([
   Promise.allSettled((rows.data??[]).map(row=>processInbox(admin,row))),
   Promise.allSettled((batch.data??[]).map((ctx:Parameters<typeof settleMerchantContext>[1])=>settleMerchantContext(admin,ctx)))
  ]);
  const processed=settled.filter(r=>r.status==='fulfilled').length,recovered=restored.filter(r=>r.status==='fulfilled').length;
  return jsonOk({processed,recovered,pending:(rows.data?.length??0)-processed},{headers:{'Cache-Control':'no-store'}});
 }catch{return jsonError(503,'pending','Retry later.');}
}
