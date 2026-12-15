import 'server-only';
import type {SupabaseClient} from '@supabase/supabase-js';
import {merchantTestSettingsEnabled} from './settings';
import {openCredentials} from './crypto';
import {findCapturedTestPayment} from '@/lib/razorpay-test-client.mjs';
export function merchantTestCheckoutEnabled(){return process.env.PRINTLY_MERCHANT_RAZORPAY_TEST_CHECKOUT==='1'&&merchantTestSettingsEnabled()}
export type MerchantContext={kind:'customer'|'subscription';entity_id:string;scope:string;version:string;shop_id:string;actor:string|null;amount_paise:number;state:string;gateway_order_id:string|null};
export async function merchantContext(admin:SupabaseClient,kind:MerchantContext['kind'],id:string):Promise<MerchantContext>{
 const r=await admin.rpc('merchant_test_context',{p_kind:kind,p_id:id});
 if(r.error||!r.data||r.data.kind!==kind||r.data.entity_id!==id)throw Error('Payment account unavailable');
 return r.data;
}
export async function credentialVersion(admin:SupabaseClient,version:string,scope?:string){
 let query=admin.from('razorpay_test_credentials').select('scope,version,encrypted_value').eq('version',version);
 if(scope)query=query.eq('scope',scope);
 const r=await query.single();if(r.error||!r.data)throw Error('Payment account unavailable');
 const c=openCredentials(r.data.encrypted_value,r.data.scope,process.env.PRINTLY_GATEWAY_ENCRYPTION_KEY!);
 if(!/^rzp_test_[A-Za-z0-9]+$/.test(c.keyId)||!c.keySecret||!c.webhookSecret)throw Error('Invalid test credentials');
 return {config:{keyId:c.keyId,secret:c.keySecret},webhookSecret:c.webhookSecret};
}
export async function merchantConfig(admin:SupabaseClient,kind:MerchantContext['kind'],id:string,shop?:string,actor?:string){
 const ctx=await merchantContext(admin,kind,id);
 if((kind==='customer'&&ctx.scope!==`shop:${ctx.shop_id}`)||(kind==='subscription'&&(ctx.scope!=='platform'||(shop&&ctx.shop_id!==shop)||(actor&&ctx.actor!==actor))))throw Error('Payment account mismatch');
 return (await credentialVersion(admin,ctx.version,ctx.scope)).config;
}
export async function gatewayAvailable(admin:SupabaseClient,scope:string){
 if(!merchantTestCheckoutEnabled())return false;
 try{const r=await admin.from('razorpay_test_credentials').select('version').eq('scope',scope).order('created_at',{ascending:false}).order('version',{ascending:false}).limit(1);return !r.error&&!!r.data?.length}catch{return false}
}
/** Shared by signed webhook and durable retry worker. No browser amounts or IDs. */
export async function settleMerchantContext(admin:SupabaseClient,ctx:MerchantContext){
 if(!ctx.gateway_order_id||!['ready','paid'].includes(ctx.state))throw Error('Payment not ready');
 const {config}=await credentialVersion(admin,ctx.version,ctx.scope);
 const payment=await findCapturedTestPayment(config,{orderId:ctx.gateway_order_id,amountPaise:ctx.amount_paise});
 if(!payment)throw Error('Capture pending');
 const r=ctx.kind==='customer'
  ?await admin.rpc('finish_test_customer_payment',{p_order_id:ctx.entity_id,p_gateway_order_id:ctx.gateway_order_id,p_payment_id:payment})
  :await admin.rpc('finish_razorpay_test_payment',{p_shop:ctx.shop_id,p_purchase:ctx.entity_id,p_actor:ctx.actor,p_order:ctx.gateway_order_id,p_payment:payment});
 if(r.error||!r.data)throw Error('Settlement pending');
}
/** Disabling merchant checkout must not accidentally rebind an old reservation to global keys. */
export async function assertLegacyUnbound(admin:SupabaseClient,kind:MerchantContext['kind'],id:string){
 const r=await admin.from('merchant_test_bindings').select('entity_id').eq('kind',kind).eq('entity_id',id).maybeSingle();
 if(r.error){if(['42P01','PGRST205'].includes(r.error.code))return;throw Error('Payment account unavailable')}
 if(r.data)throw Error('Merchant checkout is disabled');
}
