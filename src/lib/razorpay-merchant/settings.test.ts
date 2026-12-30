import {afterEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({profile:vi.fn(),staff:vi.fn(),db:vi.fn()}));
vi.mock('@/lib/api',async()=>{const actual=await vi.importActual<any>('@/lib/api');return {...actual,getSessionProfile:m.profile,getStaffContext:m.staff}});
vi.mock('@/lib/supabase',()=>({createAdminSupabase:m.db}));
vi.mock('@/lib/rate-limit',()=>({enforcePublicRateLimit:async()=>null}));
import {merchantTestSettingsEnabled,testSettings} from './settings';
function enable(){vi.stubEnv('PRINTLY_MERCHANT_RAZORPAY_TEST_SETTINGS','1');vi.stubEnv('PRINTLY_GATEWAY_ENCRYPTION_KEY','ab'.repeat(32));vi.stubEnv('PRINTLY_ISOLATED_TEST','1');vi.stubEnv('VERCEL_PROJECT_ID','prj_wP9dOsgFjQjhHGYcAiC5qGA7bQD1');vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://rahfmpsdbwbktlobntkm.supabase.co');vi.stubEnv('NEXT_PUBLIC_SITE_URL','https://printly-native-test.vercel.app');}
const req=()=>new Request('https://printly-native-test.vercel.app/api/admin/razorpay-test-settings');
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks()});
it('disabled by default and cannot enable on production database',()=>{expect(merchantTestSettingsEnabled()).toBe(false);enable();expect(merchantTestSettingsEnabled()).toBe(true);vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://production.supabase.co');expect(merchantTestSettingsEnabled()).toBe(false)});
it('rejects subscription delegates and guests',async()=>{enable();m.profile.mockResolvedValue({user:{id:'a'},profile:{id:'a',role:'customer'}});expect((await testSettings(req(),'admin')).status).toBe(403);m.profile.mockResolvedValue(null);expect((await testSettings(req(),'admin')).status).toBe(403)});
it('rejects cross-origin mutations',async()=>{enable();expect((await testSettings(new Request(req().url,{method:'PUT',headers:{origin:'https://other.test'}}),'admin')).status).toBe(403)});
it('only returns masked status, never encrypted or clear secrets',async()=>{enable();m.profile.mockResolvedValue({user:{id:'a'},profile:{id:'a',role:'admin'}});m.db.mockReturnValue({from:()=>({select:()=>({eq:()=>({order:()=>({limit:async()=>({data:[{key_suffix:'1234'}]})})})})})});const res=await testSettings(req(),'admin');expect(res.status).toBe(200);const text=await res.text();expect(text).toContain('1234');expect(text).not.toContain('keySecret');expect(res.headers.get('cache-control')).toContain('no-store')});
it('rejects staff configuring a shop they do not own',async()=>{enable();m.staff.mockResolvedValue({isAdmin:false,membershipError:false,shopIds:['shop'],user:{id:'employee'}});m.db.mockReturnValue({from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{owner_id:'owner'}})})})})});expect((await testSettings(new Request('https://printly-native-test.vercel.app/api/shop/razorpay-test-settings'),'shop')).status).toBe(403)});
it('rejects live keys and unrecognized secret fields without storing them',async()=>{enable();m.profile.mockResolvedValue({user:{id:'a'},profile:{id:'a',role:'admin'}});const insert=vi.fn();m.db.mockReturnValue({from:()=>({insert})});const res=await testSettings(new Request(req().url,{method:'PUT',headers:{origin:'https://printly-native-test.vercel.app'},body:JSON.stringify({keyId:'rzp_live_bad',keySecret:'fictional-secret',webhookSecret:'fictional-webhook-secret',scope:'shop:other'})}),'admin');expect(res.status).toBe(422);expect(insert).not.toHaveBeenCalled()});
it('checks stored credentials without creating orders or marking webhooks verified',async()=>{
 enable();m.profile.mockResolvedValue({user:{id:'a'},profile:{id:'a',role:'admin'}});
 const {sealCredentials}=await import('./crypto');const encrypted=sealCredentials({keyId:'rzp_test_fictional',keySecret:'fictional-secret',webhookSecret:'fictional-webhook-secret'},'platform','ab'.repeat(32));
 m.db.mockReturnValue({from:()=>({select:()=>({eq:()=>({order:()=>({limit:async()=>({data:[{encrypted_value:encrypted}]})})})})})});
 const provider=vi.fn(async(_url:string)=>Response.json({}));vi.stubGlobal('fetch',provider);
 try{const response=await testSettings(new Request(req().url,{method:'POST',headers:{origin:'https://printly-native-test.vercel.app'},body:JSON.stringify({action:'verify'})}),'admin');expect(response.status).toBe(200);expect(await response.json()).toEqual({apiVerified:true,webhookVerified:false});expect(provider.mock.calls[0][0]).toBe('https://api.razorpay.com/v1/orders?count=1');}finally{vi.unstubAllGlobals()}
});
