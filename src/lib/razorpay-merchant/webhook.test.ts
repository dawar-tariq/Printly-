import {createHmac} from 'node:crypto';
import {beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({credential:vi.fn(),settle:vi.fn()}));
vi.mock('./checkout',()=>({credentialVersion:m.credential,settleMerchantContext:m.settle}));
import {receiveWebhook,processInbox} from './webhook';
const version='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',secret='synthetic-webhook-secret';
const payload={event:'payment.captured',payload:{payment:{entity:{order_id:'order_123'}}}};
function request(body:unknown=payload,signature?:string,event='event_123'){
 const raw=JSON.stringify(body);return new Request('https://printly-native-test.vercel.app/api/webhook',{method:'POST',body:raw,headers:{'x-razorpay-signature':signature??createHmac('sha256',secret).update(raw).digest('hex'),'x-razorpay-event-id':event}});
}
function database(){
 const rows=new Map<string,any>(),rpc=vi.fn(async()=>({data:{version,gateway_order_id:'order_123',kind:'customer'}}));
 const admin:any={rpc,from:()=>({
  upsert:async(row:any)=>{if(!rows.has(row.event_id))rows.set(row.event_id,{...row,processed:false,attempts:0});return {}},
  select:()=>({match:({event_id}:any)=>({single:async()=>({data:rows.get(event_id)})})}),
  update:(patch:any)=>({match:async({event_id}:any)=>{Object.assign(rows.get(event_id),patch);return {}}}),
 })};return {admin,rows,rpc};
}
beforeEach(()=>{vi.resetAllMocks();m.credential.mockResolvedValue({webhookSecret:secret});m.settle.mockResolvedValue(undefined)});
it('rejects unsigned, malformed and tampered bodies before writing inbox or settling',async()=>{
 const {admin,rows}=database();expect((await receiveWebhook(request(payload,'a'.repeat(64)),version,admin)).status).toBe(400);expect(rows.size).toBe(0);expect(m.settle).not.toHaveBeenCalled();
 expect((await receiveWebhook(request(),'bad-version',admin)).status).toBe(404);
 const req=request();Object.defineProperty(req,'body',{value:new ReadableStream({start(c){c.enqueue(new Uint8Array(65537));c.close()}})});
 expect((await receiveWebhook(req,version,admin)).status).toBe(413);
});
it('durably records signed event before capture verification and acknowledges duplicates idempotently',async()=>{
 const {admin,rows}=database();m.settle.mockImplementationOnce(async()=>{expect(rows.get('event_123').processed).toBe(false)});
 expect((await receiveWebhook(request(),version,admin)).status).toBe(200);expect(rows.get('event_123').processed).toBe(true);
 expect((await receiveWebhook(request(),version,admin)).status).toBe(200);expect(m.settle).toHaveBeenCalledTimes(1);
});
it('leaves failed capture/settlement pending and retries from durable state without a browser',async()=>{
 const {admin,rows}=database();m.settle.mockRejectedValueOnce(Error('capture unavailable'));
 expect((await receiveWebhook(request(),version,admin)).status).toBe(503);expect(rows.get('event_123').processed).toBe(false);
 await processInbox(admin,rows.get('event_123'));expect(rows.get('event_123').processed).toBe(true);expect(rows.get('event_123').attempts).toBe(2);
});
it('does not fulfill unrelated, authorized, failed or refunded signed events',async()=>{
 const {admin,rows}=database();for(const event of ['payment.authorized','payment.failed','refund.processed'])expect((await receiveWebhook(request({...payload,event}),version,admin)).status).toBe(200);
 expect(rows.size).toBe(0);expect(m.settle).not.toHaveBeenCalled();
});
it('rejects reused event IDs with different signed content and wrong-account context',async()=>{
 const {admin,rows,rpc}=database();await receiveWebhook(request(),version,admin);
 expect((await receiveWebhook(request({...payload,event:'order.paid'}),version,admin)).status).toBe(409);
 rpc.mockResolvedValueOnce({data:{version:'other',gateway_order_id:'order_123',kind:'customer'}});
 expect((await receiveWebhook(request(payload,undefined,'event_other'),version,admin)).status).toBe(503);expect(rows.get('event_other').processed).toBe(false);expect(m.settle).toHaveBeenCalledTimes(1);
});
