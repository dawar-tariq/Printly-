import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
const state=vi.hoisted(()=>({session:null as null|{user:{id:string}},rpc:vi.fn()}));
vi.mock('@/lib/api',()=>({getSessionProfile:async()=>state.session,jsonOk:(data:unknown,init?:ResponseInit)=>Response.json(data,init),jsonError:(status:number,code:string,message:string)=>Response.json({error:{code,message}},{status})}));
vi.mock('@/lib/supabase',()=>({createAdminSupabase:()=>({rpc:state.rpc})}));
import { GET } from './route';
const old=process.env.PRINTLY_ISOLATED_TEST;
beforeEach(()=>{process.env.PRINTLY_ISOLATED_TEST='1';state.session={user:{id:'verified-id'}};state.rpc.mockReset().mockResolvedValue({data:{code:'ABCDEF123456',status:'active',referred_shops:2,earned_paise:6000,paid_paise:1000},error:null});});
afterEach(()=>{if(old===undefined) delete process.env.PRINTLY_ISOLATED_TEST; else process.env.PRINTLY_ISOLATED_TEST=old;});
describe('test affiliate summary',()=>{
  it('requires isolated test mode and a verified session',async()=>{delete process.env.PRINTLY_ISOLATED_TEST;expect((await GET()).status).toBe(404);process.env.PRINTLY_ISOLATED_TEST='1';state.session=null;expect((await GET()).status).toBe(401);expect(state.rpc).not.toHaveBeenCalled();});
  it('derives actor from session and returns actual safe totals',async()=>{const r=await GET();expect(r.status).toBe(200);expect(r.headers.get('cache-control')).toContain('no-store');expect(state.rpc).toHaveBeenCalledWith('program_affiliate_test_summary',{p_actor:'verified-id'});expect(await r.json()).toEqual({code:'ABCDEF123456',status:'active',url:'https://printly-native-test.vercel.app/shop/signup?referral=ABCDEF123456',referredShops:2,earnedPaise:6000,paidPaise:1000,availablePaise:5000});});
  it('fails closed on missing, inconsistent, unsafe or failed results',async()=>{state.rpc.mockResolvedValueOnce({error:{message:'AFFILIATE_NOT_FOUND'}});expect((await GET()).status).toBe(404);state.rpc.mockResolvedValueOnce({data:{code:'ABCDEF123456',status:'active',referred_shops:2,earned_paise:1,paid_paise:2}});expect((await GET()).status).toBe(503);state.rpc.mockRejectedValueOnce(new Error('private'));expect((await GET()).status).toBe(503);});
});
