import 'server-only';
import {z} from 'zod';
import {getSessionProfile,getStaffContext,jsonError,jsonOk} from '@/lib/api';
import {createAdminSupabase} from '@/lib/supabase';
import {readJsonBody} from '@/lib/request-body';
import {enforcePublicRateLimit} from '@/lib/rate-limit';
import {testRazorpayConfig} from '@/lib/razorpay-test-client.mjs';
import {sealCredentials,openCredentials} from './crypto';
export function merchantTestSettingsEnabled(){
 // Reuse the exact isolated project/database/site gate without requiring platform payment keys.
 return process.env.PRINTLY_MERCHANT_RAZORPAY_TEST_SETTINGS==='1'&&!!testRazorpayConfig({...process.env,RAZORPAY_TEST_KEY_ID:'rzp_test_environmentgate',RAZORPAY_TEST_KEY_SECRET:'environment-gate-only'})&&/^[a-f0-9]{64}$/i.test(process.env.PRINTLY_GATEWAY_ENCRYPTION_KEY??'');
}
const schema=z.object({keyId:z.string().regex(/^rzp_test_[A-Za-z0-9]+$/),keySecret:z.string().min(8).max(256),webhookSecret:z.string().min(16).max(256)}).strict();
const noStore={headers:{'Cache-Control':'private, no-store'}};
export async function testSettings(req:Request,area:'shop'|'admin'){
 if(!merchantTestSettingsEnabled())return jsonError(404,'unavailable','Test gateway settings are not enabled.');
 const site=process.env.NEXT_PUBLIC_SITE_URL!;
 if(new URL(req.url).origin!==site||new URL(req.url).search|| (req.method!=='GET'&&req.headers.get('origin')!==site))return jsonError(403,'origin','Open settings from Printly.');
 const admin=createAdminSupabase();let scope:string,actor:string;
 if(area==='admin'){
  const session=await getSessionProfile();if(!session||session.profile?.id!==session.user.id||session.profile.role!=='admin')return jsonError(403,'forbidden','Full admin access required.');
  scope='platform';actor=session.user.id;
 }else{
  const staff=await getStaffContext({allowExpired:true});if(!staff||staff.isAdmin||staff.membershipError||!staff.shopIds.length)return jsonError(403,'forbidden','Shop owner access required.');
  const id=staff.shopIds[0];const shop=await admin.from('shops').select('owner_id').eq('id',id).maybeSingle();
  if(shop.error)return jsonError(503,'unavailable','Could not check shop ownership.');
  if(shop.data?.owner_id!==staff.user.id)return jsonError(403,'forbidden','Only the shop owner can configure payments.');
  scope=`shop:${id}`;actor=staff.user.id;
 }
 if(req.method==='GET'){
  const result=await admin.from('razorpay_test_credentials').select('key_suffix,created_at,version').eq('scope',scope).order('created_at',{ascending:false}).limit(1);
  if(result.error)return jsonError(503,'unavailable','Test credential storage is not installed yet.');
  return jsonOk({configured:!!result.data?.length,keySuffix:result.data?.[0]?.key_suffix??null,webhookUrl:result.data?.[0]?.version?`${site}/api/razorpay-test/webhook/${result.data[0].version}`:null,checkoutEnabled:process.env.PRINTLY_MERCHANT_RAZORPAY_TEST_CHECKOUT==='1'},noStore);
 }
 const limited=await enforcePublicRateLimit(req,'draft_changes');if(limited)return limited;
 if(req.method==='POST'){
  const body=z.object({action:z.literal('verify')}).strict().safeParse(await readJsonBody(req));
  if(!body.success)return jsonError(422,'validation','Invalid API access check.');
  try{
   const stored=await admin.from('razorpay_test_credentials').select('encrypted_value').eq('scope',scope).order('created_at',{ascending:false}).limit(1);
   if(stored.error)return jsonError(503,'storage_unavailable','Could not load saved credentials. Retry later.');
   if(!stored.data?.length)return jsonError(409,'not_configured','Save test credentials before checking API access.');
   const credentials=openCredentials(stored.data[0].encrypted_value,scope,process.env.PRINTLY_GATEWAY_ENCRYPTION_KEY!);
   if(!/^rzp_test_[A-Za-z0-9]+$/.test(credentials.keyId))return jsonError(422,'test_keys_only','Only Razorpay test credentials are allowed.');
   const response=await fetch('https://api.razorpay.com/v1/orders?count=1',{method:'GET',headers:{authorization:`Basic ${Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString('base64')}`},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
   await response.body?.cancel();
   if(response.status===401)return jsonError(422,'invalid_credentials','Razorpay rejected this test Key ID / Key Secret pair. Copy both from the same test account.');
   if(!response.ok)return jsonError(503,'provider_unavailable','Razorpay could not confirm API access right now. Retry later or check account restrictions.');
   return jsonOk({apiVerified:true,webhookVerified:false},noStore);
  }catch{return jsonError(503,'verification_unavailable','Could not check Razorpay API access. Credentials were not changed; retry later.');}
 }
 const parsed=schema.safeParse(await readJsonBody(req));if(!parsed.success)return jsonError(422,'validation','Use a test Key ID starting rzp_test_, an API secret of at least 8 characters, and a separate webhook signing secret of 16–256 characters. Live keys are not accepted on this test site.');
 try{
  const encrypted=sealCredentials(parsed.data,scope,process.env.PRINTLY_GATEWAY_ENCRYPTION_KEY!);
  const result=await admin.from('razorpay_test_credentials').insert({scope,encrypted_value:encrypted,key_suffix:parsed.data.keyId.slice(-4),actor}).select('version').single();
  if(result.error||!result.data)return jsonError(503,'unavailable','Could not save test credentials.');
  return jsonOk({configured:true,keySuffix:parsed.data.keyId.slice(-4),webhookUrl:`${site}/api/razorpay-test/webhook/${result.data.version}`,checkoutEnabled:process.env.PRINTLY_MERCHANT_RAZORPAY_TEST_CHECKOUT==='1'},noStore);
 }catch{return jsonError(503,'unavailable','Could not save test credentials.');}
}
