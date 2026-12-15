import {enforcePublicRateLimit} from '@/lib/rate-limit';
import {merchantTestCheckoutEnabled,merchantConfig,assertLegacyUnbound} from '@/lib/razorpay-merchant/checkout';
import { z } from 'zod';
import { getStaffContext, jsonError, jsonOk } from '@/lib/api';
import { readJsonBody } from '@/lib/request-body';
import { createTestRazorpayOrder, testRazorpayConfig, verifyTestRazorpayPayment, findCapturedTestPayment } from '@/lib/razorpay-test-client.mjs';

const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('order'),purchase_id:z.string().uuid()}).strict(),
 z.object({action:z.literal('recover'),purchase_id:z.string().uuid()}).strict(),
 z.object({action:z.literal('verify'),purchase_id:z.string().uuid(),payment_id:z.string().regex(/^pay_[A-Za-z0-9]{6,30}$/),signature:z.string().regex(/^[a-fA-F0-9]{64}$/)}).strict(),
]);
const noStore={headers:{'Cache-Control':'private, no-store'}};
export async function POST(req:Request){
 const merchant=merchantTestCheckoutEnabled();let config=testRazorpayConfig(process.env);if(!merchant&&!config)return jsonError(404,'unavailable','Test checkout is unavailable.');
 const staff=await getStaffContext({allowExpired:true});if(!staff || staff.isAdmin || !staff.shopIds.length || staff.subscriptionError)return jsonError(403,'forbidden','Shop owner sign-in required.');
 const parsed=input.safeParse(await readJsonBody(req));if(!parsed.success)return jsonError(422,'validation','Invalid test checkout request.');
 const shopId=new URL(req.url).searchParams.get('shop_id')??staff.shopIds[0], body=parsed.data;
 if(!staff.shopIds.includes(shopId))return jsonError(403,'forbidden','Shop owner sign-in required.');
 if(merchant){const limited=await enforcePublicRateLimit(req,body.action==='order'?'checkout':'tracking');if(limited)return limited;}
 if(!merchant){try{await assertLegacyUnbound(staff.admin,'subscription',body.purchase_id)}catch{return jsonError(503,'gateway_unavailable','Merchant checkout is disabled. Do not pay again.')}}
 const result=await staff.admin.rpc(body.action==='order'?(merchant?'reserve_merchant_test_subscription':'reserve_razorpay_test_order'):'get_razorpay_test_order',{p_shop:shopId,p_purchase:body.purchase_id,p_actor:staff.user.id});
 if(result.error || !result.data)return jsonError(409,'unavailable','Could not access this test request. Refresh its status.');
 if(merchant){try{config=await merchantConfig(staff.admin,'subscription',body.purchase_id,shopId,staff.user.id)}catch{return jsonError(503,'gateway_unavailable','Payment account unavailable. Do not pay again.')}}
 if(!config)return jsonError(503,'gateway_unavailable','Payment account unavailable.');
 const order=result.data as {created:boolean;state:string;amount_paise:number;order_id?:string};
 if(body.action==='order'){
  if(order.created){
   let remote;
   try {remote=await createTestRazorpayOrder(config,body.purchase_id,order.amount_paise)}
   catch {try { await staff.admin.rpc('mark_razorpay_test_unknown',{p_purchase:body.purchase_id}); } catch {};return jsonError(503,'order_unknown','Order outcome is uncertain. Do not pay or retry; contact support.');}
   const saved=await staff.admin.rpc('bind_razorpay_test_order',{p_purchase:body.purchase_id,p_order:remote.id});
   if(saved.error || saved.data!==true)return jsonError(503,'order_unknown','Order outcome is uncertain. Do not pay or retry; contact support.');
   return jsonOk({key_id:config.keyId,order_id:remote.id,amount_paise:remote.amount,currency:'INR'},noStore);
  }
  if(order.state==='ready')return jsonError(409,'order_pending','Checkout was already opened. Check payment status instead of paying again.');
  return jsonError(409,'order_pending','This request is already processing or needs review. Do not pay again.');
 }
 if(!order.order_id || !['ready','paid'].includes(order.state))return jsonError(409,'order_pending','This test order needs review. Do not pay again.');
 try{
  if(body.action==='recover'){
   const paymentId=await findCapturedTestPayment(config,{orderId:order.order_id,amountPaise:order.amount_paise});
   if(!paymentId)return jsonOk({ok:false},noStore);
   const done=await staff.admin.rpc('finish_razorpay_test_payment',{p_shop:shopId,p_purchase:body.purchase_id,p_actor:staff.user.id,p_order:order.order_id,p_payment:paymentId});
   if(done.error || !done.data)return jsonError(503,'verification_pending','Payment verification needs review. Do not pay again.');
   return jsonOk({ok:true},noStore);
  }
  const valid=await verifyTestRazorpayPayment(config,{orderId:order.order_id,paymentId:body.payment_id,amountPaise:order.amount_paise},body.signature);
  if(!valid)return jsonError(409,'not_captured','Payment has not been verified as captured. Do not pay again; retry verification.');
  const done=await staff.admin.rpc('finish_razorpay_test_payment',{p_shop:shopId,p_purchase:body.purchase_id,p_actor:staff.user.id,p_order:order.order_id,p_payment:body.payment_id});
  if(done.error || !done.data)return jsonError(503,'verification_pending','Payment verification needs review. Do not pay again.');
  return jsonOk({ok:true},noStore);
 }catch{return jsonError(503,'verification_pending','Could not verify payment yet. Do not pay again; retry verification.');}
}
