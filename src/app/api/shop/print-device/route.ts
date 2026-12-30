import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { assertStaffOfShop, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';
import { readJsonBody } from '@/lib/request-body';
import { testRazorpayConfig } from '@/lib/razorpay-test-client.mjs';

const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('register'),shop_id:z.string().uuid(),platform:z.enum(['windows','android'])}).strict(),
 z.object({action:z.literal('revoke'),shop_id:z.string().uuid(),device_id:z.string().uuid()}).strict(),
 z.object({action:z.literal('enabled'),shop_id:z.string().uuid(),enabled:z.boolean()}).strict(),
]);
export async function POST(req:Request){
 if(!testRazorpayConfig(process.env))return jsonError(404,'unavailable','Test printing unavailable');
 // Cookie requests must originate at the dedicated test site. Native bearer
 // calls arrive only through the existing authenticated native gateway.
 if(req.headers.get('origin')!=='https://printly-native-test.vercel.app')return jsonError(403,'origin','Use the test shop website');
 const parsed=schema.safeParse(await readJsonBody(req));if(!parsed.success)return jsonError(422,'validation','Invalid request');
 const b=parsed.data,staff=await assertStaffOfShop(b.shop_id);
 if(!staff)return jsonError(403,'forbidden','Shop owner required');
 const admin=createAdminSupabase();
 const {data:shop}=await admin.from('shops').select('owner_id').eq('id',b.shop_id).maybeSingle();
 if(shop?.owner_id!==staff.user.id)return jsonError(403,'forbidden','Shop owner required');
 if(b.action==='register'){
  const token=randomBytes(32).toString('hex');
  const result=await admin.from('qa_print_devices').insert({shop_id:b.shop_id,platform:b.platform,token_hash:createHash('sha256').update(token).digest('hex')}).select('id').single();
  if(result.error)return jsonError(503,'unavailable','Device registration unavailable');
  return jsonOk({device_id:result.data.id,token},{headers:{'Cache-Control':'no-store'}});
 }
 const result=b.action==='revoke'?await admin.from('qa_print_devices').update({revoked:true}).eq('id',b.device_id).eq('shop_id',b.shop_id):await admin.from('qa_auto_print_settings').upsert({shop_id:b.shop_id,enabled:b.enabled,updated_at:new Date().toISOString()});
 return result.error?jsonError(503,'unavailable','Could not save printing settings'):jsonOk({ok:true});
}
