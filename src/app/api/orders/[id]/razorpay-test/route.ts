import {enforcePublicRateLimit} from '@/lib/rate-limit';
import {merchantTestCheckoutEnabled,merchantConfig,assertLegacyUnbound} from '@/lib/razorpay-merchant/checkout';
import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';
import { requestHasDraftAccess } from '@/lib/draft-access';
import { readJsonBody } from '@/lib/request-body';
import { testRazorpayConfig, createTestRazorpayOrder, verifyTestRazorpayPayment, findCapturedTestPayment } from '@/lib/razorpay-test-client.mjs';

const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('order')}).strict(),
 z.object({action:z.literal('recover')}).strict(),
 z.object({action:z.literal('verify'),payment_id:z.string().regex(/^pay_[A-Za-z0-9]{6,30}$/),signature:z.string().regex(/^[a-fA-F0-9]{64}$/)}).strict(),
]);
const noStore={headers:{'Cache-Control':'private, no-store'}};
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const merchant=merchantTestCheckoutEnabled();let config=testRazorpayConfig(process.env);if(!merchant&&!config)return jsonError(404,'unavailable','Test checkout is unavailable.');
 const {id}=await params;if(!requestHasDraftAccess(req,id))return jsonError(403,'draft_session','Order session expired. Contact the shop before paying again.');
 const parsed=input.safeParse(await readJsonBody(req));if(!parsed.success)return jsonError(422,'validation','Invalid test payment request.');
 const admin=createAdminSupabase(),body=parsed.data;
 if(merchant){const limited=await enforcePublicRateLimit(req,body.action==='order'?'checkout':'tracking');if(limited)return limited;}
 if(merchant){try{config=await merchantConfig(admin,'customer',id)}catch{return jsonError(503,'gateway_unavailable','Payment account unavailable. Do not pay again.')}}
 if(!config)return jsonError(503,'gateway_unavailable','Payment account unavailable.');
 if(!merchant){try{await assertLegacyUnbound(admin,'customer',id)}catch{return jsonError(503,'gateway_unavailable','Merchant checkout is disabled. Do not pay again.')}}
 const result=await admin.rpc(body.action==='order'?'claim_test_customer_order':'get_test_customer_order',{p_order_id:id});
 if(result.error||!result.data)return jsonError(409,'order_unavailable','Could not access this test payment.');
 const order=result.data as {state:string;amount_paise:number;gateway_order_id?:string;claimed?:boolean};
 if(body.action==='order'){
  if(!order.claimed)return jsonError(409,'order_pending','Checkout already started. Check the payment status; do not pay again.');
  try{
   const remote=await createTestRazorpayOrder(config,id,order.amount_paise);
   const saved=await admin.rpc('bind_test_customer_order',{p_order_id:id,p_gateway_order_id:remote.id});
   if(saved.error || saved.data!==true)return jsonError(503,'order_unknown','Checkout needs review. Do not pay again.');
   return jsonOk({key_id:config.keyId,order_id:remote.id,amount_paise:remote.amount,currency:'INR'},noStore);
  }catch{try{await admin.rpc('unknown_test_customer_order',{p_order_id:id})}catch{}return jsonError(503,'order_unknown','Checkout needs review. Do not pay again.');}
 }
 if(order.state==='paid')return jsonOk({ok:true},noStore);
 if(order.state!=='ready'||!order.gateway_order_id)return jsonError(409,'order_pending','Test checkout is not ready. Do not pay again.');
 try{
  let paymentId:string|null=null;
  if(body.action==='recover')paymentId=await findCapturedTestPayment(config,{orderId:order.gateway_order_id,amountPaise:order.amount_paise});
  else if(await verifyTestRazorpayPayment(config,{orderId:order.gateway_order_id,paymentId:body.payment_id,amountPaise:order.amount_paise},body.signature))paymentId=body.payment_id;
  if(!paymentId)return jsonOk({ok:false},noStore);
  const finished=await admin.rpc('finish_test_customer_payment',{p_order_id:id,p_gateway_order_id:order.gateway_order_id,p_payment_id:paymentId});
  if(finished.error||!finished.data)return jsonError(503,'verification_pending','Payment needs review. Do not pay again.');
  return jsonOk({ok:true},noStore);
 }catch{return jsonError(503,'verification_pending','Could not check payment yet. Do not pay again.');}
}
