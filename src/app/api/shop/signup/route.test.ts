import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const rpc = vi.fn();
  const createUser = vi.fn();
  const deleteUser = vi.fn();
  const upload = vi.fn();
  const remove = vi.fn();
  const readShop = vi.fn();
  const limit = vi.fn();
  return { rpc, createUser, deleteUser, upload, remove, readShop, limit, admin: {
    rpc, auth: { admin: { createUser, deleteUser } }, storage: { from: () => ({ upload, remove }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: readShop }) }) }),
  } };
});
vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ enforcePublicRateLimit: mocks.limit }));
vi.mock('@/lib/supabase', () => ({ createAdminSupabase: () => mocks.admin }));
vi.mock('@/lib/api', () => ({
  jsonOk: (data: unknown) => Response.json(data),
  jsonError: (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status }),
}));
import { POST } from './route';
import { SHOP_SIGNUP_POLICY_REVISION } from '@/lib/shop-signup-consent';

const base = { policy_consent: true, policy_revision: SHOP_SIGNUP_POLICY_REVISION, shop_name: 'Bright Prints', owner_name: 'Asha Khan', email: 'asha@example.com', password: 'new-password-123', phone: '9906000000', address: 'Shop 4', city: 'Srinagar' };
function request(body: unknown) {
  return new Request('http://localhost/api/shop/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.limit.mockResolvedValue(null);
  mocks.createUser.mockResolvedValue({ data: { user: { id: 'b2222222-2222-4222-8222-222222222221' } }, error: null });
  mocks.deleteUser.mockResolvedValue({ error: null });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
  mocks.readShop.mockResolvedValue({ data: null, error: null });
  mocks.rpc.mockImplementation(async (name: string, args: { p_shop?: { short_code: string } }) => {
    if (name === 'shop_name_exists') return { data: false, error: null };
    return { data: { short_code: args.p_shop!.short_code, duplicate_name: false }, error: null };
  });
});

describe('shop signup', () => {
  it.each([false, undefined, 'true'])("requires explicit consent (%s) before creating an account", async (policy_consent) => {
    const response = await POST(request({ ...base, policy_consent }));
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe('consent_required');
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('rejects an outdated policy version before creating an account', async () => {
    const response = await POST(request({ ...base, policy_revision: 'old' }));
    expect(response.status).toBe(422);
    expect(mocks.createUser).not.toHaveBeenCalled();
  });
  it('stops a rate-limited request before checking names or creating accounts', async () => {
    mocks.limit.mockResolvedValueOnce(Response.json({ error: { code: 'rate_limited' } }, { status: 429 }));
    expect((await POST(request(base))).status).toBe(429);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.createUser).not.toHaveBeenCalled();
  });
  it('creates a unique-name application without proof and assigns a code URL', async () => {
    const response = await POST(request(base));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.customer_path).toBe(`/s/p-${body.short_code.toLowerCase()}`);
    expect(body.short_code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    const params = mocks.rpc.mock.calls.find(([name]) => name === 'create_shop_application_with_consent')![1];
    expect(params.p_photo_path).toBeNull();
    expect(params.p_shop.slug).not.toContain('bright');
    expect(params.p_services).toHaveLength(5);
  });

  it('does not expose authentication-provider error details', async () => {
    mocks.createUser.mockResolvedValueOnce({ data: { user: null }, error: { code: 'unexpected_failure', message: 'internal diagnostic that must stay private' } });
    const response = await POST(request(base));
    expect(response.status).toBe(422);
    expect(JSON.stringify(await response.json())).not.toContain('internal diagnostic');
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it('rejects a duplicate without proof before creating an account', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: true, error: null });
    const response = await POST(request(base));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('duplicate_name_requires_proof');
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it('accepts a GSTIN for a duplicate but leaves it for admin review', async () => {
    mocks.rpc.mockImplementation(async (name: string, args: { p_shop?: { short_code: string } }) => name === 'shop_name_exists'
      ? { data: true, error: null } : { data: { short_code: args.p_shop!.short_code, duplicate_name: true }, error: null });
    const response = await POST(request({ ...base, gstin: '01abcde1234f1z5' }));
    expect(response.status).toBe(200);
    expect((await response.json()).duplicate_name).toBe(true);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it('uploads a duplicate-name shop photo privately and links it to the new shop', async () => {
    mocks.rpc.mockImplementation(async (name: string, args: { p_shop?: { short_code: string } }) => name === 'shop_name_exists'
      ? { data: true, error: null } : { data: { short_code: args.p_shop!.short_code, duplicate_name: true }, error: null });
    const form = new FormData();
    form.append('payload', JSON.stringify(base));
    form.append('proof', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'shop.png', { type: 'image/png' }));
    const response = await POST(new Request('http://localhost/api/shop/signup', { method: 'POST', body: form }));
    expect(response.status).toBe(200);
    const params = mocks.rpc.mock.calls.find(([name]) => name === 'create_shop_application_with_consent')![1];
    expect(params.p_photo_path).toMatch(new RegExp(`^${params.p_shop.id}/.+\\.png$`));
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('cleans up the auth account when a simultaneous duplicate is detected', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: false, error: null }).mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'DUPLICATE_NAME_PROOF_REQUIRED' } });
    const response = await POST(request(base));
    expect(response.status).toBe(409);
    expect(mocks.deleteUser).toHaveBeenCalledOnce();
  });

  it('retries a random code collision instead of linking to another shop', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: false, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate key violates shops_short_code_key' } })
      .mockImplementationOnce(async (_name: string, args: { p_shop: { short_code: string } }) => ({ data: { short_code: args.p_shop.short_code, duplicate_name: false }, error: null }));
    const response = await POST(request(base));
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledTimes(3);
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it('recovers an already committed application after a lost RPC response', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: false, error: null }).mockImplementationOnce(async (_name, args) => {
      mocks.readShop.mockResolvedValueOnce({ data: { owner_id: args.p_shop.owner_id, short_code: args.p_shop.short_code }, error: null });
      return { data: null, error: { code: 'PGRST003', message: 'connection lost' } };
    });
    const response = await POST(request(base));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.customer_path).toBe(`/s/p-${body.short_code.toLowerCase()}`);
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('does not delete the account or submitted photo when a lost response cannot be resolved', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: true, error: null }).mockRejectedValueOnce(new Error('network lost'));
    mocks.readShop.mockResolvedValueOnce({ data: null, error: { message: 'lookup unavailable' } });
    const form = new FormData();
    form.append('payload', JSON.stringify(base));
    form.append('proof', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'shop.png', { type: 'image/png' }));
    const response = await POST(new Request('http://localhost/api/shop/signup', { method: 'POST', body: form }));
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatchObject({ code: 'signup_unconfirmed', message: expect.stringMatching(/signing in before submitting again/i) });
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});

describe('isolated programme attribution', () => {
  const previous = process.env.PRINTLY_ISOLATED_TEST;
  beforeEach(() => { process.env.PRINTLY_ISOLATED_TEST = '1'; });
  afterEach(() => { if (previous === undefined) delete process.env.PRINTLY_ISOLATED_TEST; else process.env.PRINTLY_ISOLATED_TEST = previous; });
  it('passes one code to the transactional signup wrapper', async () => {
    const response = await POST(request({ ...base, referral_code: 'ABCDEF123456' }));
    expect(response.status).toBe(200);
    const call = mocks.rpc.mock.calls.find(([name]) => name === 'create_shop_application_with_consent');
    expect(call?.[1]).toMatchObject({ p_referral_code: 'ABCDEF123456' });
    expect(call?.[1].p_policy_revision).toBe(SHOP_SIGNUP_POLICY_REVISION);
  });
  it('rejects attempts to submit old multiple code fields', async () => {
    const response = await POST(request({ ...base, referral_code: 'ABCDEF123456', affiliate_code: 'ABCDEF123456', owner_code: 'FEDCBA654321' }));
    expect(response.status).toBe(422);
    expect(mocks.createUser).not.toHaveBeenCalled();
  });
  it('uses the ordinary signup when no codes are present', async () => {
    expect((await POST(request(base))).status).toBe(200);
    expect(mocks.rpc.mock.calls.some(([name]) => name === 'create_shop_application_with_consent')).toBe(true);
  });
  it('rejects invalid code format before creating a user', async () => {
    expect((await POST(request({ ...base, referral_code: 'bad!' }))).status).toBe(422);
    expect(mocks.createUser).not.toHaveBeenCalled();
  });
  it('rejects programmes outside isolated test mode', async () => {
    delete process.env.PRINTLY_ISOLATED_TEST;
    expect((await POST(request({ ...base, referral_code: 'FEDCBA654321' }))).status).toBe(404);
    expect(mocks.createUser).not.toHaveBeenCalled();
  });
  it('reports a definitively rejected code and cleans the new account', async () => {
    mocks.rpc.mockImplementation(async (name: string) => name === 'shop_name_exists'
      ? { data: false, error: null }
      : { data: null, error: { code: 'P0001', message: 'INVALID_REFERRAL_CODE' } });
    const response = await POST(request({ ...base, referral_code: 'FEDCBA654321' }));
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe('invalid_referral_code');
    expect(mocks.deleteUser).toHaveBeenCalledOnce();
  });
  it('does not delete an account if the wrapper outcome is unconfirmed', async () => {
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === 'shop_name_exists') return { data: false, error: null };
      throw new Error('network');
    });
    const response = await POST(request({ ...base, referral_code: 'ABCDEF123456' }));
    expect(response.status).toBe(503);
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });
});
