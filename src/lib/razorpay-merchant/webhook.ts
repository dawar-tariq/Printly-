import 'server-only';
import {createHash} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {z} from 'zod';
import {readBodyBytes} from '@/lib/request-body';
import {jsonError,jsonOk} from '@/lib/api';
import {validWebhook} from './crypto';
import {credentialVersion,settleMerchantContext,type MerchantContext} from './checkout';
const eventSchema=z.object({event:z.enum(['payment.captured','order.paid']),payload:z.object({payment:z.object({entity:z.object({order_id:z.string().regex(/^order_[A-Za-z0-9]+$/)})})})});
export async function processInbox(admin:SupabaseClient,row:{version:string;event_id:string;gateway_order_id:string;attempts:number}){
 const key={version:row.version,event_id:row.event_id};
 const attempt=await admin.from('merchant_test_webhook_inbox').update({attempts:row.attempts+1,last_attempt_at:new Date().toISOString()}).match(key);
 if(attempt.error)throw Error('Inbox unavailable');
 const r=await admin.rpc('merchant_test_webhook_context',{p_version:row.version,p_gateway:row.gateway_order_id});
 if(r.error||!r.data||r.data.version!==row.version||r.data.gateway_order_id!==row.gateway_order_id)throw Error('Unknown payment');
 await settleMerchantContext(admin,r.data as MerchantContext);
 const done=await admin.from('merchant_test_webhook_inbox').update({processed:true}).match(key);
 if(done.error)throw Error('Inbox unavailable');
}
export async function receiveWebhook(req:Request,version:string,admin:SupabaseClient){
 if(!z.string().uuid().safeParse(version).success)return jsonError(404,'unavailable','Unavailable.');
 let raw:Uint8Array;
 try{raw=await readBodyBytes(req,64*1024)}catch{return jsonError(413,'body','Invalid webhook body.');}
 let secret:string;
 try{secret=(await credentialVersion(admin,version)).webhookSecret}catch{return jsonError(503,'unavailable','Webhook unavailable.');}
 if(!validWebhook(raw,req.headers.get('x-razorpay-signature')??'',secret))return jsonError(400,'signature','Invalid webhook signature.');
 let parsed:unknown;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}catch{return jsonError(400,'body','Invalid webhook body.');}
 // Ignore unrelated signed events, never fulfill on authorization, failure or refund.
 if(!parsed||typeof parsed!=='object'||!('event' in parsed))return jsonError(400,'body','Invalid event.');
 if(!['payment.captured','order.paid'].includes(String(parsed.event)))return jsonOk({received:true});
 const e=eventSchema.safeParse(parsed),eventId=req.headers.get('x-razorpay-event-id');
 if(!e.success||!eventId||eventId.length>200)return jsonError(400,'body','Missing event identity.');
 const row={version,event_id:eventId,body_hash:createHash('sha256').update(raw).digest('hex'),gateway_order_id:e.data.payload.payment.entity.order_id};
 const saved=await admin.from('merchant_test_webhook_inbox').upsert(row,{onConflict:'version,event_id',ignoreDuplicates:true});
 if(saved.error)return jsonError(503,'pending','Retry webhook delivery.');
 const stored=await admin.from('merchant_test_webhook_inbox').select('version,event_id,body_hash,gateway_order_id,processed,attempts').match({version,event_id:eventId}).single();
 if(stored.error||!stored.data)return jsonError(503,'pending','Retry webhook delivery.');
 if(stored.data.body_hash!==row.body_hash)return jsonError(409,'event_conflict','Event identity conflict.');
 if(!stored.data.processed){try{await processInbox(admin,stored.data)}catch{return jsonError(503,'pending','Payment processing pending. Retry webhook delivery.');}}
 return jsonOk({received:true},{headers:{'Cache-Control':'no-store'}});
}
