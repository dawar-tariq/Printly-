import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ staff: null as null | Record<string, unknown>, rpc: vi.fn() }));
vi.mock('@/lib/api', () => ({ getStaffContext: async () => state.staff, jsonOk: (data: unknown, init?: ResponseInit) => Response.json(data, init), jsonError: (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status }) }));
import { GET } from './route';
const old = process.env.PRINTLY_ISOLATED_TEST;
beforeEach(() => { process.env.PRINTLY_ISOLATED_TEST = '1'; state.rpc.mockReset(); state.staff = { user: { id: 'owner' }, shopIds: ['shop'], isAdmin: false, admin: { rpc: state.rpc } }; state.rpc.mockResolvedValue({ data: { attributed_shops: 4, currently_qualified_shops: 2 }, error: null }); });
afterEach(() => { if (old === undefined) delete process.env.PRINTLY_ISOLATED_TEST; else process.env.PRINTLY_ISOLATED_TEST = old; });
describe('referral progress', () => {
  it('is disabled outside QA and requires a verified owner session', async () => { delete process.env.PRINTLY_ISOLATED_TEST; expect((await GET()).status).toBe(404); process.env.PRINTLY_ISOLATED_TEST = '1'; state.staff = null; expect((await GET()).status).toBe(401); state.staff = { isAdmin: true, shopIds: ['shop'] }; expect((await GET()).status).toBe(403); expect(state.rpc).not.toHaveBeenCalled(); });
  it('returns database counts for the server-selected shop and actor', async () => { const r = await GET(); expect(await r.json()).toEqual({ attributedShops: 4, qualifiedShops: 2 }); expect(r.headers.get('cache-control')).toContain('no-store'); expect(state.rpc).toHaveBeenCalledWith('program_owner_test_progress', { p_shop_id: 'shop', p_actor: 'owner' }); });
  it('fails closed on unauthorized and malformed results', async () => { state.rpc.mockResolvedValueOnce({ error: { message: 'APPROVED_OWNER_REQUIRED' } }); expect((await GET()).status).toBe(403); state.rpc.mockResolvedValueOnce({ data: { attributed_shops: 1, currently_qualified_shops: 2 }, error: null }); expect((await GET()).status).toBe(503); });
});
