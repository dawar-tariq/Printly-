import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state=vi.hoisted(()=>({session:null as any,rpc:vi.fn()}));
vi.mock('@/lib/api',()=>({getSessionProfile:async()=>state.session,jsonOk:(v:unknown,i?:ResponseInit)=>Response.json(v,i),jsonError:(s:number,c:string,m:string)=>Response.json({error:{code:c,message:m}},{status:s})}));
vi.mock('@/lib/supabase',()=>({createAdminSupabase:()=>({rpc:state.rpc})}));
import { GET } from './route';
const old=process.env.PRINTLY_ISOLATED_TEST;
const id='05a74b20-10d2-4914-80b7-34ada3911f4b';
const req=(query=`kind=affiliate&recipient=${id}&month=2026-11`)=>new Request(`https://example.test/api/admin/programme-earnings/detail?${query}`);
beforeEach(()=>{process.env.PRINTLY_ISOLATED_TEST='1';state.session={user:{id:'admin-session'},profile:{role:'admin'}};state.rpc.mockReset().mockImplementation(async (name:string)=>name==='program_admin_affiliate_payment_details'?{data:null,error:null}:{data:{offset:0,profile:{email:'demo@example.test',code:'ABC123',status:'active',referred_shops:1},entries:[{purchase_id:id,shop_name:'Test',term:'monthly',payment_paise:100000,commission_paise:30000,rate_percent:30,recorded_at:'2026-11-01T00:00:00Z'}]}})});
afterEach(()=>{if(old===undefined)delete process.env.PRINTLY_ISOLATED_TEST;else process.env.PRINTLY_ISOLATED_TEST=old});
describe('recipient details',()=>{
 it('gates production and non-admin access',async()=>{delete process.env.PRINTLY_ISOLATED_TEST;expect((await GET(req())).status).toBe(404);process.env.PRINTLY_ISOLATED_TEST='1';state.session.profile.role='owner';expect((await GET(req())).status).toBe(403);expect(state.rpc).not.toHaveBeenCalled()});
 it('validates parameters and uses verified admin identity',async()=>{expect((await GET(req('kind=affiliate&recipient=invalid&month=2026-11'))).status).toBe(422);const r=await GET(req());expect(r.status).toBe(200);expect(r.headers.get('cache-control')).toContain('no-store');expect(state.rpc).toHaveBeenCalledWith('program_recipient_monthly_detail',{p_actor:'admin-session',p_kind:'affiliate',p_recipient:id,p_referring_shop:null,p_month:'2026-11-01',p_offset:0})});
 it('returns an error, not invented details, on database failure',async()=>{state.rpc.mockResolvedValueOnce({error:{message:'RECIPIENT_NOT_FOUND'}});expect((await GET(req())).status).toBe(404);state.rpc.mockRejectedValueOnce(new Error('private'));expect((await GET(req())).status).toBe(503)});
});
