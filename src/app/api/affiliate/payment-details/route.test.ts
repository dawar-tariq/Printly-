import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
const state=vi.hoisted(()=>({session:null as any,rpc:vi.fn()}));
vi.mock('@/lib/api',()=>({getSessionProfile:async()=>state.session,jsonOk:(v:unknown,i?:ResponseInit)=>Response.json(v,i),jsonError:(s:number,c:string,m:string)=>Response.json({error:{code:c,message:m}},{status:s})}));
vi.mock('@/lib/supabase',()=>({createAdminSupabase:()=>({rpc:state.rpc})}));
import { GET,PUT,DELETE } from './route';
const old=process.env.PRINTLY_ISOLATED_TEST;
const req=(body:unknown)=>new Request('https://example.test/api/affiliate/payment-details',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
beforeEach(()=>{process.env.PRINTLY_ISOLATED_TEST='1';state.session={user:{id:'verified-affiliate'}};state.rpc.mockReset().mockResolvedValue({data:null,error:null});});
afterEach(()=>{if(old===undefined)delete process.env.PRINTLY_ISOLATED_TEST;else process.env.PRINTLY_ISOLATED_TEST=old});
describe('test-only affiliate payment details',()=>{
 it('denies outside QA and requires a session',async()=>{delete process.env.PRINTLY_ISOLATED_TEST;expect((await GET()).status).toBe(404);process.env.PRINTLY_ISOLATED_TEST='1';state.session=null;expect((await DELETE()).status).toBe(401);expect(state.rpc).not.toHaveBeenCalled()});
 it('rejects real IDs and extra fields',async()=>{expect((await PUT(req({accountName:'Name',upiId:'real@bank'}))).status).toBe(422);expect((await PUT(req({accountName:'Name',upiId:'fake@invalid.example',actor:'someone'}))).status).toBe(422);expect(state.rpc).not.toHaveBeenCalled()});
 it('passes only the verified actor to save',async()=>{state.rpc.mockResolvedValueOnce({data:{account_name:'Demo',upi_id:'fake@invalid.example',updated_at:'2026-11-01T00:00:00Z'},error:null});const r=await PUT(req({accountName:'Demo',upiId:'fake@invalid.example'}));expect(r.status).toBe(200);expect(r.headers.get('cache-control')).toContain('no-store');expect(state.rpc).toHaveBeenCalledWith('program_affiliate_payment_self',{p_actor:'verified-affiliate',p_action:'save',p_name:'Demo',p_upi:'fake@invalid.example'})});
 it('fails closed on unavailable database',async()=>{state.rpc.mockRejectedValueOnce(new Error('private'));expect((await GET()).status).toBe(503)});
});
