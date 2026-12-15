import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ session: null as any, rpc: vi.fn() }));
vi.mock('@/lib/api', () => ({ getSessionProfile: async () => state.session, jsonOk: (v: unknown, i?: ResponseInit) => Response.json(v, i), jsonError: (s: number, c: string, m: string) => Response.json({ error: { code:c, message:m } }, { status:s }) }));
vi.mock('@/lib/supabase', () => ({ createAdminSupabase: () => ({ rpc: state.rpc }) }));
import { GET } from './route';
const old = process.env.PRINTLY_ISOLATED_TEST;
const req = (query = 'month=2026-11') => new Request(`https://example.test/api/admin/programme-earnings?${query}`);
beforeEach(() => { process.env.PRINTLY_ISOLATED_TEST='1'; state.session={user:{id:'session-admin'},profile:{role:'admin'}}; state.rpc.mockReset().mockResolvedValue({data:{offset:0,records:[{kind:'affiliate',recipient_id:'affiliate',recipient_email:'a@example.test',referring_shop_id:null,earnings_count:2,earned_paise:3000}]},error:null}); });
afterEach(() => { if(old===undefined) delete process.env.PRINTLY_ISOLATED_TEST; else process.env.PRINTLY_ISOLATED_TEST=old; });
describe('test earnings report', () => {
  it('is unavailable outside QA and requires an admin session', async () => { delete process.env.PRINTLY_ISOLATED_TEST; expect((await GET(req())).status).toBe(404); process.env.PRINTLY_ISOLATED_TEST='1'; state.session={user:{id:'x'},profile:{role:'owner'}}; expect((await GET(req())).status).toBe(403); expect(state.rpc).not.toHaveBeenCalled(); });
  it('validates month and offset before database access', async () => { for (const query of ['month=2026-13','month=2019-01','month=2026-11&offset=-1','month=2026-11&offset=100001']) expect((await GET(req(query))).status).toBe(422); expect(state.rpc).not.toHaveBeenCalled(); });
  it('uses session identity and returns real data without caching', async () => { const r=await GET(req()); expect(r.status).toBe(200); expect(r.headers.get('cache-control')).toContain('no-store'); expect(state.rpc).toHaveBeenCalledWith('program_monthly_earnings',{p_actor:'session-admin',p_month:'2026-11-01',p_offset:0}); expect((await r.json()).records[0].earned_paise).toBe(3000); });
  it('fails closed if database fails or returns invalid amounts', async () => { state.rpc.mockResolvedValueOnce({error:{message:'private'}}); expect((await GET(req())).status).toBe(503); state.rpc.mockResolvedValueOnce({data:{offset:0,records:[{kind:'affiliate',recipient_id:'x',recipient_email:null,earnings_count:1,earned_paise:-1}]}}); expect((await GET(req())).status).toBe(503); });
  it('provides a next-page indicator without exposing extra rows', async () => { const row={kind:'owner',recipient_id:'x',recipient_email:null,earnings_count:1,earned_paise:0}; state.rpc.mockResolvedValueOnce({data:{offset:0,records:Array(101).fill(row)}}); const body=await (await GET(req())).json(); expect(body.records).toHaveLength(100); expect(body.hasMore).toBe(true); });
});
