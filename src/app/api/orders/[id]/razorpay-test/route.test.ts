vi.mock('@/lib/rate-limit',()=>({enforcePublicRateLimit:async()=>null}));
const gateway=vi.hoisted(()=>({enabled:vi.fn(),config:vi.fn(),legacy:vi.fn()}));
vi.mock('@/lib/razorpay-merchant/checkout',()=>({merchantTestCheckoutEnabled:gateway.enabled,merchantConfig:gateway.config,assertLegacyUnbound:gateway.legacy}));
import { beforeEach,describe,expect,it,vi } from 'vitest';
const m=vi.hoisted(()=>({rpc:vi.fn(),access:vi.fn(),config:vi.fn(),create:vi.fn(),verify:vi.fn(),recover:vi.fn()}));
vi.mock('@/lib/api',()=>({jsonError:(status:number,code:string,message:string)=>Response.json({error:{code,message}},{status}),jsonOk:(data:unknown)=>Response.json(data)}));
vi.mock('@/lib/supabase',()=>({createAdminSupabase:()=>({rpc:m.rpc})}));
vi.mock('@/lib/draft-access',()=>({requestHasDraftAccess:m.access}));
vi.mock('@/lib/razorpay-test-client.mjs',()=>({testRazorpayConfig:m.config,createTestRazorpayOrder:m.create,verifyTestRazorpayPayment:m.verify,findCapturedTestPayment:m.recover}));
import { POST } from './route';
const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',params={params:Promise.resolve({id})},req=(body:object)=>new Request('https://printly-native-test.vercel.app/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
beforeEach(()=>{vi.resetAllMocks();m.config.mockReturnValue({keyId:'rzp_test_123',secret:'test'});m.access.mockReturnValue(true);});
describe('customer test gateway',()=>{
 it('rejects the request without the capability or isolated config',async()=>{m.access.mockReturnValue(false);expect((await POST(req({action:'order'}),params)).status).toBe(403);m.config.mockReturnValue(null);expect((await POST(req({action:'order'}),params)).status).toBe(404);expect(m.rpc).not.toHaveBeenCalled()});
 it('claims once and binds the external order',async()=>{m.rpc.mockResolvedValueOnce({data:{claimed:true,amount_paise:100}}).mockResolvedValueOnce({data:true});m.create.mockResolvedValue({id:'order_123',amount:100,currency:'INR'});expect((await POST(req({action:'order'}),params)).status).toBe(200);expect(m.rpc.mock.calls.map(x=>x[0])).toEqual(['claim_test_customer_order','bind_test_customer_order'])});
 it('never creates twice when already claimed',async()=>{m.rpc.mockResolvedValue({data:{claimed:false,state:'ready'}});expect((await POST(req({action:'order'}),params)).status).toBe(409);expect(m.create).not.toHaveBeenCalled()});
 it('never finalizes a payment without provider verification',async()=>{m.rpc.mockResolvedValueOnce({data:{state:'ready',gateway_order_id:'order_123',amount_paise:100}});m.verify.mockResolvedValue(false);const res=await POST(req({action:'verify',payment_id:'pay_123456',signature:'a'.repeat(64)}),params);expect(await res.json()).toEqual({ok:false});expect(m.rpc).toHaveBeenCalledTimes(1)});
 it('reconciles captured payment using trusted order and amount',async()=>{m.rpc.mockResolvedValueOnce({data:{state:'ready',gateway_order_id:'order_123',amount_paise:100}}).mockResolvedValueOnce({data:{ok:true}});m.recover.mockResolvedValue('pay_123456');expect((await POST(req({action:'recover'}),params)).status).toBe(200);expect(m.recover.mock.calls[0][1]).toEqual({orderId:'order_123',amountPaise:100});expect(m.rpc.mock.calls[1][0]).toBe('finish_test_customer_payment')});
});

it('creates a customer gateway order using only the immutable shop account, not global keys',async()=>{gateway.enabled.mockReturnValue(true);gateway.config.mockResolvedValue({keyId:'rzp_test_shop',secret:'shop-secret'});m.config.mockReturnValue(null);m.rpc.mockResolvedValueOnce({data:{claimed:true,amount_paise:100}}).mockResolvedValueOnce({data:true});m.create.mockResolvedValue({id:'order_123',amount:100,currency:'INR'});expect((await POST(req({action:'order'}),params)).status).toBe(200);expect(m.create.mock.calls[0][0]).toEqual({keyId:'rzp_test_shop',secret:'shop-secret'});expect(gateway.config.mock.calls[0].slice(1)).toEqual(['customer',id]);});
it('does not claim or create when the bound merchant credentials cannot be loaded',async()=>{gateway.enabled.mockReturnValue(true);gateway.config.mockRejectedValue(Error('wrong scope'));expect((await POST(req({action:'order'}),params)).status).toBe(503);expect(m.rpc).not.toHaveBeenCalled();expect(m.create).not.toHaveBeenCalled()});
