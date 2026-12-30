import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ staff: null as null | Record<string, unknown>, rpc: vi.fn() }));
vi.mock('@/lib/api', () => ({
  getStaffContext: async () => state.staff,
  jsonOk: (data: unknown, init?: ResponseInit) => Response.json(data, init),
  jsonError: (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status }),
}));
import { POST } from './route';
const old = process.env.PRINTLY_ISOLATED_TEST;
beforeEach(() => {
  process.env.PRINTLY_ISOLATED_TEST = '1'; state.rpc.mockReset();
  state.staff = { user: { id: 'owner' }, shopIds: ['shop'], isAdmin: false, membershipError: false, admin: { rpc: state.rpc } };
  state.rpc.mockResolvedValue({ data: 'ABCDEF123456', error: null });
});
afterEach(() => { if (old === undefined) delete process.env.PRINTLY_ISOLATED_TEST; else process.env.PRINTLY_ISOLATED_TEST = old; });
describe('test owner referral code API', () => {
  it('fails closed outside the test environment before auth or database access', async () => {
    delete process.env.PRINTLY_ISOLATED_TEST;
    expect((await POST()).status).toBe(404); expect(state.rpc).not.toHaveBeenCalled();
  });
  it('uses verified session identity and first workspace shop', async () => {
    const response = await POST();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ code: 'ABCDEF123456', url: 'https://printly-native-test.vercel.app/shop/signup?referral=ABCDEF123456' });
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(state.rpc).toHaveBeenCalledWith('program_owner_code', { p_shop_id: 'shop', p_actor: 'owner' });
  });
  it('rejects signed-out users, admins and users with no shop', async () => {
    state.staff = null; expect((await POST()).status).toBe(401);
    state.staff = { isAdmin: true, shopIds: ['shop'] }; expect((await POST()).status).toBe(403);
    state.staff = { isAdmin: false, shopIds: [] }; expect((await POST()).status).toBe(403);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it('denies non-owner staff or unapproved shops based on the database check', async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: 'APPROVED_OWNER_REQUIRED' } });
    expect((await POST()).status).toBe(403);
  });
  it('fails safely when membership, database or returned data cannot be verified', async () => {
    state.staff = { membershipError: true }; expect((await POST()).status).toBe(503);
    state.staff = { user: { id: 'owner' }, shopIds: ['shop'], admin: { rpc: state.rpc } };
    state.rpc.mockResolvedValueOnce({ data: 'bad!', error: null }); expect((await POST()).status).toBe(503);
    state.rpc.mockRejectedValueOnce(new Error('network')); expect((await POST()).status).toBe(503);
  });
});
