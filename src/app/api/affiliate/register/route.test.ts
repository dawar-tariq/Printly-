import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOP_SIGNUP_POLICY_REVISION } from '@/lib/shop-signup-consent';
const state = vi.hoisted(() => ({ session: null as null | { user: { id: string } }, rpc: vi.fn() }));
vi.mock('@/lib/api', () => ({
  getSessionProfile: async () => state.session,
  jsonOk: (data: unknown, init?: ResponseInit) => Response.json(data, init),
  jsonError: (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status }),
}));
vi.mock('@/lib/supabase', () => ({ createAdminSupabase: () => ({ rpc: state.rpc }) }));
import { POST } from './route';
const old = process.env.PRINTLY_ISOLATED_TEST;
const request = (body: unknown) => new Request('https://example.test/api/affiliate/register', { method: 'POST', body: JSON.stringify(body) });
const consent = { policy_consent: true, policy_revision: SHOP_SIGNUP_POLICY_REVISION };
beforeEach(() => {
  process.env.PRINTLY_ISOLATED_TEST = '1'; state.session = { user: { id: 'verified-session-id' } }; state.rpc.mockReset();
  state.rpc.mockResolvedValue({ data: { code: 'ABCDEF123456', status: 'active' }, error: null });
});
afterEach(() => { if (old === undefined) delete process.env.PRINTLY_ISOLATED_TEST; else process.env.PRINTLY_ISOLATED_TEST = old; });
describe('affiliate registration (isolated test only)', () => {
  it('is disabled outside isolated QA', async () => { delete process.env.PRINTLY_ISOLATED_TEST; expect((await POST(request(consent))).status).toBe(404); expect(state.rpc).not.toHaveBeenCalled(); });
  it('requires explicit current consent and rejects a client-supplied identity', async () => {
    for (const body of [{}, { ...consent, policy_consent: false }, { ...consent, policy_revision: 'old' }, { ...consent, actor: 'other' }]) expect((await POST(request(body))).status).toBe(422);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it('requires a session and passes only the verified actor to the database', async () => {
    state.session = null; expect((await POST(request(consent))).status).toBe(401);
    state.session = { user: { id: 'verified-session-id' } };
    const response = await POST(request(consent)); expect(response.status).toBe(200);
    expect(state.rpc).toHaveBeenCalledWith('program_register_affiliate_with_consent', { p_actor: 'verified-session-id', p_policy_revision: SHOP_SIGNUP_POLICY_REVISION });
    expect(await response.json()).toEqual({ code: 'ABCDEF123456', status: 'active', url: 'https://printly-native-test.vercel.app/shop/signup?referral=ABCDEF123456' });
    expect(response.headers.get('cache-control')).toContain('no-store');
  });
  it('fails closed for unverified accounts, bad results and database errors', async () => {
    state.rpc.mockResolvedValueOnce({ error: { message: 'VERIFIED_ACCOUNT_REQUIRED' } }); expect((await POST(request(consent))).status).toBe(403);
    state.rpc.mockResolvedValueOnce({ data: { code: 'bad!', status: 'active' }, error: null }); expect((await POST(request(consent))).status).toBe(503);
    state.rpc.mockRejectedValueOnce(new Error('network')); expect((await POST(request(consent))).status).toBe(503);
  });
});
