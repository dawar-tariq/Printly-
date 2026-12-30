import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({enabled:vi.fn(),db:vi.fn(),process:vi.fn(),settle:vi.fn()}));
vi.mock('@/lib/supabase',()=>({createAdminSupabase:m.db}));
vi.mock('@/lib/razorpay-merchant/checkout',()=>({merchantTestCheckoutEnabled:m.enabled,settleMerchantContext:m.settle}));
vi.mock('@/lib/razorpay-merchant/webhook',()=>({processInbox:m.process}));
import {POST} from './route';
const secret='fictional-recovery-secret-32-characters';
const req=(authorization='')=>new Request('https://printly-native-test.vercel.app/api/razorpay-test/reconcile',{method:'POST',headers:{authorization}});
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv('PRINTLY_MERCHANT_RECONCILE_SECRET',secret);m.enabled.mockReturnValue(true)});
afterEach(()=>vi.unstubAllEnvs());
it('is unavailable outside isolated opt-in and rejects missing/wrong scheduler auth before database access',async()=>{
 m.enabled.mockReturnValue(false);expect((await POST(req(`Bearer ${secret}`))).status).toBe(404);m.enabled.mockReturnValue(true);
 for(const auth of ['',`Bearer ${'x'.repeat(secret.length)}`,'Bearer short'])expect((await POST(req(auth))).status).toBe(403);
 vi.stubEnv('PRINTLY_MERCHANT_RECONCILE_SECRET','short');expect((await POST(req('Bearer short'))).status).toBe(403);expect(m.db).not.toHaveBeenCalled();
});
it('retries inbox and missed-webhook reservations while leaving failures available for another run',async()=>{
 const ctx={kind:'customer',entity_id:'fictional'},rpc=vi.fn(async()=>({data:[ctx]}));
 m.db.mockReturnValue({rpc,from:()=>({select:()=>({eq:()=>({order:()=>({limit:async()=>({data:[{event_id:'one'},{event_id:'two'}]})})})})})});
 m.process.mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error('provider unavailable'));m.settle.mockResolvedValue(undefined);
 const res=await POST(req(`Bearer ${secret}`));expect(res.status).toBe(200);expect(await res.json()).toEqual({processed:1,recovered:1,pending:1});expect(rpc).toHaveBeenCalledWith('claim_merchant_test_recovery_batch');expect(m.settle.mock.calls[0][1]).toEqual(ctx);
});
