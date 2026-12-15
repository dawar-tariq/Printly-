import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {afterAll,beforeAll,beforeEach,expect,it} from 'vitest';
let db:PGlite;
const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',shop='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',other='cccccccc-cccc-4ccc-8ccc-cccccccccccc',id='dddddddd-dddd-4ddd-8ddd-dddddddddddd',file='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const q=(s:string,p:unknown[]=[])=>db.query<any>(s,p);
const rpc=async(s:string,p:unknown[]=[]) => (await q(`select public.${s}(${p.map((_,i)=>`$${i+1}`).join(',')}) v`,p)).rows[0]?.v;
const migration=async(s:string)=>db.exec(readFileSync(`supabase/migrations/${s}.sql`,'utf8'));
beforeAll(async()=>{
 db=new PGlite();const source=readFileSync('src/lib/subscriptions-db.test.ts','utf8');await db.exec(source.match(/const schema = `([\s\S]*?)`;/)![1]);
 for(const s of ['0010_order_draft_safeguards','0011_subscriptions','0016_duplex_sheet_rates','0017_subscription_offers','0021_shop_availability','0048_razorpay_test_orders_qa','0049_razorpay_test_activation_qa','0050_razorpay_customer_orders_qa','0051_auto_print_foundation_qa','0052_auto_print_devices_qa'])await migration(s);
 for(const s of ['test_credentials','checkout','base_functions'])await db.exec(readFileSync(`supabase/razorpay_merchant_opt_in/${s}.sql`,'utf8'));
 await q("insert into public.profiles values($1,'shop_staff'),($2,'shop_staff')",[owner,other]);
 await q("insert into public.shops(id,owner_id,name,upi_id) values($1,$2,'Synthetic',null)",[shop,owner]);
},30000);
afterAll(async()=>{await db?.close()});
beforeEach(async()=>{
 await db.exec('truncate public.qa_auto_print_settings,public.merchant_test_webhook_inbox,public.merchant_test_bindings,public.razorpay_test_credentials,public.razorpay_test_orders,public.razorpay_test_customer_orders,public.subscription_purchases,public.subscription_events,public.shop_subscriptions,public.orders cascade');
 await q("update public.subscription_plan set monthly_paise=10000,upi_id=null,payee_name=null");
 await q("insert into public.shop_subscriptions(shop_id,term,started_at,expires_at) values($1,'grace',now(),now()+interval '1 month')",[shop]);
 for(const scope of [`shop:${shop}`,'platform'])await q("insert into public.razorpay_test_credentials(scope,encrypted_value,key_suffix,actor) values($1,'ciphertext','1234',$2)",[scope,owner]);
});
async function checkout(){
 await q('insert into public.orders(id,shop_id) values($1,$2)',[id,shop]);
 await q("insert into public.order_files(id,order_id,shop_id,storage_path,original_name,mime) values($1,$2,$3,'synthetic.pdf','synthetic.pdf','application/pdf')",[file,id,shop]);
 await q("insert into public.order_items(order_id,file_id,service,copies,pages) values($1,$2,'print',2,1)",[id,file]);
 const item=(await q('select id from public.order_items where order_id=$1',[id])).rows[0];
 const order=(await q('select draft_version from public.orders where id=$1',[id])).rows[0];
 const snapshot={name:'Synthetic',upi_id:null,eta_minutes:20,rush_surcharge_bps:1000,status:'active'};
 await rpc('commit_merchant_test_customer_checkout',[id,order.draft_version,'[]',1800,JSON.stringify(snapshot),JSON.stringify([{id:item.id,unit_price_paise:100,line_total_paise:200}]),JSON.stringify({method:'upi',customer_name:'Synthetic',customer_phone:'9797000000',total_paise:236,subtotal_paise:200,tax_paise:36,quote_token:'a'.repeat(64)})]);
}
it('pins the shop version, verifies/queues once and enqueues the existing printer flow once',async()=>{
 await q('insert into public.qa_auto_print_settings(shop_id,enabled) values($1,true)',[shop]);
 await checkout();const ctx=await rpc('merchant_test_context',['customer',id]);expect(ctx.scope).toBe(`shop:${shop}`);
 await q("insert into public.razorpay_test_credentials(scope,encrypted_value,key_suffix,actor) values($1,'rotated','9999',$2)",[`shop:${shop}`,owner]);expect((await rpc('merchant_test_context',['customer',id])).version).toBe(ctx.version);
 await rpc('claim_test_customer_order',[id]);await rpc('bind_test_customer_order',[id,'order_123']);
 await rpc('finish_test_customer_payment',[id,'order_123','pay_123456']);await rpc('finish_test_customer_payment',[id,'order_123','pay_123456']);
 expect((await q('select status,payment_status from public.orders where id=$1',[id])).rows[0]).toMatchObject({status:'queued',payment_status:'confirmed'});
 expect((await q('select * from public.qa_auto_print_jobs')).rows).toHaveLength(1);
 expect((await q('select * from public.order_status_events')).rows).toHaveLength(1);
});
it('pins platform credentials and activates a subscription once without a UPI ID or manual approval',async()=>{
 const quote=await rpc('quote_subscription_offer',[shop,owner,'monthly',null]);
 const purchase=(await rpc('start_merchant_test_subscription_with_offer',[shop,owner,'monthly',null,randomUUID(),JSON.stringify(quote)])).purchase;
 expect(purchase.upi_id).toBe(null);expect(purchase.gateway_provider).toBe('merchant_test');
 await rpc('reserve_merchant_test_subscription',[shop,purchase.id,owner]);const ctx=await rpc('merchant_test_context',['subscription',purchase.id]);expect(ctx.scope).toBe('platform');
 await rpc('bind_razorpay_test_order',[purchase.id,'order_456']);
 await rpc('finish_razorpay_test_payment',[shop,purchase.id,owner,'order_456','pay_987654']);const expiry=(await q('select expires_at from public.shop_subscriptions')).rows[0].expires_at;
 await rpc('finish_razorpay_test_payment',[shop,purchase.id,owner,'order_456','pay_987654']);expect((await q('select expires_at from public.shop_subscriptions')).rows[0].expires_at).toEqual(expiry);
});
it('forbids cross-account webhook routing and immutable binding/credential changes',async()=>{
 await checkout();await rpc('claim_test_customer_order',[id]);await rpc('bind_test_customer_order',[id,'order_123']);const ctx=await rpc('merchant_test_context',['customer',id]);const platform=(await q("select version from public.razorpay_test_credentials where scope='platform'")).rows[0];
 expect(await rpc('merchant_test_webhook_context',[platform.version,'order_123'])).toBe(null);
 expect((await rpc('merchant_test_webhook_context',[ctx.version,'order_123'])).entity_id).toBe(id);
 await expect(q("update public.merchant_test_bindings set scope='platform'")).rejects.toThrow('IMMUTABLE_GATEWAY_BINDING');await expect(q("delete from public.razorpay_test_credentials")).rejects.toThrow('IMMUTABLE_GATEWAY_BINDING');
});
it('rolls back checkout when shop credentials are missing',async()=>{
 await db.exec('truncate public.razorpay_test_credentials cascade');await expect(checkout()).rejects.toThrow('GATEWAY_NOT_CONFIGURED');
 expect((await q('select payment_method from public.orders')).rows[0].payment_method).toBe(null);expect((await q('select * from public.payments')).rows).toHaveLength(0);
});
it('denies browser credential/inbox access and finalization',async()=>{
 await db.exec('set role authenticated');try{
  for(const table of ['razorpay_test_credentials','merchant_test_bindings','merchant_test_webhook_inbox'])await expect(q(`select * from public.${table}`)).rejects.toThrow(/permission denied/i);
  await expect(rpc('merchant_test_context',['customer',id])).rejects.toThrow(/permission denied/i);
  await expect(rpc('commit_merchant_test_customer_base',[id,0,'[]',1800,'{}','[]','{}'])).rejects.toThrow(/permission denied/i);
 }finally{await db.exec('reset role')}
});
it('provides fair bounded background recovery without relying on browser or webhook delivery',async()=>{
 await checkout();await rpc('claim_test_customer_order',[id]);await rpc('bind_test_customer_order',[id,'order_recovery']);
 const batch=await rpc('claim_merchant_test_recovery_batch');expect(batch).toHaveLength(1);expect(batch[0]).toMatchObject({entity_id:id,gateway_order_id:'order_recovery',scope:`shop:${shop}`});
 expect(await rpc('claim_merchant_test_recovery_batch')).toEqual([]);
});
it('rejects manual subscription payment reports before any provider order exists',async()=>{
 const quote=await rpc('quote_subscription_offer',[shop,owner,'monthly',null]);const purchase=(await rpc('start_merchant_test_subscription_with_offer',[shop,owner,'monthly',null,randomUUID(),JSON.stringify(quote)])).purchase;
 await expect(rpc('submit_subscription_purchase',[shop,purchase.id,owner,'SYNTHETIC123'])).rejects.toThrow('CAPTURED_GATEWAY_PAYMENT_REQUIRED');
 await expect(rpc('reserve_merchant_test_subscription',[shop,purchase.id,other])).rejects.toThrow('OWNER_REQUIRED');
});
