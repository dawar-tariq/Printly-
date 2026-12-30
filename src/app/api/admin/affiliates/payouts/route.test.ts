import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ session: null as null | Record<string, unknown>, rpc: vi.fn() }));
vi.mock('@/lib/api', () => ({ getSessionProfile: async () => state.session, jsonOk: (data:unknown,init?:ResponseInit)=>Response.json(data,init), jsonError: (status:number,code:string,message:string)=>Response.json({error:{code,message}},{status}) }));
vi.mock('@/lib/supabase', () => ({ createAdminSupabase: () => ({ rpc: state.rpc }) }));
import { POST } from './route';
const old=process.env.PRINTLY_ISOLATED_TEST;
const body={affiliate_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',request_key:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',amount_paise:3000,method:'upi',reference:'PAY-123456',note:''};
const req=(value:unknown=body)=>new Request('https://example.test/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)});
beforeEach(()=>{process.env.PRINTLY_ISOLATED_TEST='1';state.session={user:{id:'admin-id'},profile:{role:'admin'}};state.rpc.mockReset().mockResolvedValue({data:{id:'payout-id'},error:null});});
afterEach(()=>{if(old===undefined) delete process.env.PRINTLY_ISOLATED_TEST; else process.env.PRINTLY_ISOLATED_TEST=old;});
describe('QA manual affiliate payouts',()=>{
  it('is disabled in production and rejects non-admins',async()=>{delete process.env.PRINTLY_ISOLATED_TEST;expect((await POST(req())).status).toBe(404);process.env.PRINTLY_ISOLATED_TEST='1';state.session={user:{id:'other'},profile:{role:'customer'}};expect((await POST(req())).status).toBe(403);expect(state.rpc).not.toHaveBeenCalled();});
  it('uses the server session actor and never accepts identity from the request',async()=>{const response=await POST(req());expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toContain('no-store');expect(state.rpc).toHaveBeenCalledWith('program_record_affiliate_payout',{p_actor:'admin-id',p_affiliate:body.affiliate_id,p_amount:3000,p_method:'upi',p_reference:'PAY-123456',p_note:'',p_request_key:body.request_key});expect((await POST(req({...body,actor:'other'}))).status).toBe(422);});
  it('handles insufficient balance, duplicate references and uncertain outcomes safely',async()=>{state.rpc.mockResolvedValueOnce({error:{message:'INSUFFICIENT_COMMISSION_BALANCE'}});expect((await POST(req())).status).toBe(409);state.rpc.mockResolvedValueOnce({error:{code:'23505'}});expect((await POST(req())).status).toBe(409);state.rpc.mockRejectedValueOnce(new Error('private'));const r=await POST(req());expect(r.status).toBe(503);expect(JSON.stringify(await r.json())).not.toContain('private');});
});
