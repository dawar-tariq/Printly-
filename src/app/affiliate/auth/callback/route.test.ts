import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ exchange: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ createServerSupabase: async () => ({ auth: { exchangeCodeForSession: state.exchange } }) }));
import { GET } from './route';
const old = process.env.PRINTLY_ISOLATED_TEST;
beforeEach(() => { process.env.PRINTLY_ISOLATED_TEST = '1'; state.exchange.mockReset().mockResolvedValue({ error: null }); });
afterEach(() => { if (old === undefined) delete process.env.PRINTLY_ISOLATED_TEST; else process.env.PRINTLY_ISOLATED_TEST = old; });
describe('affiliate email confirmation callback', () => {
  it('is disabled outside QA', async () => { delete process.env.PRINTLY_ISOLATED_TEST; expect((await GET(new Request('https://example.test/?code=secret'))).status).toBe(404); expect(state.exchange).not.toHaveBeenCalled(); });
  it('exchanges the one-time code and redirects only to the test site', async () => { const res = await GET(new Request('https://evil.test/?code=secret&next=https://evil.test')); expect(state.exchange).toHaveBeenCalledWith('secret'); expect(res.headers.get('location')).toBe('https://printly-native-test.vercel.app/affiliate/join?verification=complete'); expect(res.headers.get('cache-control')).toContain('no-store'); });
  it('does not expose provider errors or the code', async () => { state.exchange.mockRejectedValue(new Error('secret')); const res = await GET(new Request('https://example.test/?code=secret')); expect(res.headers.get('location')).toBe('https://printly-native-test.vercel.app/affiliate/join?verification=failed'); });
});
