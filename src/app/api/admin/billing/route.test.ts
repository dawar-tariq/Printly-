import { afterEach, beforeEach, it, expect, vi } from 'vitest';
const state = vi.hoisted(() => ({ session: vi.fn(), staff: vi.fn(), rpc: vi.fn(), row: vi.fn() }));
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getSessionProfile: state.session,
  getStaffContext: state.staff,
}));
vi.mock('@/lib/supabase', () => ({
  createAdminSupabase: () => ({
    rpc: state.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: state.row }) }) }),
  }),
}));
import { GET, POST } from './route';
import { PUT as changePlan } from '../subscriptions/route';
import { POST as review } from '../subscriptions/review/route';
import { POST as permanent } from '../subscriptions/permanent/route';
import { POST as pilot } from '../subscriptions/pilot/route';
import { GET as offers } from '../subscriptions/offers/route';
import { PUT as maintenance } from '../settings/route';
import { PUT as shopSettings } from '../../shop/settings/route';
const site = 'https://billing.example.test',
  user = '11111111-2222-4111-8111-111111111111',
  other = '99999999-2222-4111-8111-111111111111';
const grant = { action: 'grant', target: other, email: 'staff@example.test' };
const price = { expected_version: 1, upi_id: 'merchant@demo', monthly_paise: 15750 };
const approval = { purchase_id: other, action: 'approve', bank_checked: true, bank_reference: '1234-5678' };
const req = (body?: unknown, method = body ? 'POST' : 'GET', origin = site) =>
  new Request(site + '/api/admin/billing', {
    method,
    headers: { origin, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const as = (role = 'customer', confirmed = true) =>
  state.session.mockResolvedValue({
    user: { id: user, email_confirmed_at: confirmed ? new Date().toISOString() : null },
    profile: { role },
  });
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', site);
  vi.stubEnv('NEXT_PUBLIC_INKSETT_BILLING', '1');
  vi.stubEnv('INKSETT_BILLING_ENABLED', '1');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.example.test');
  vi.stubEnv('PRINTLY_ISOLATED_TEST', '0');
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '0');
  as();
  state.rpc.mockResolvedValue({ data: true, error: null });
  state.row.mockResolvedValue({
    data: { utr: '12345678', status: 'submitted', requested_by: other },
    error: null,
  });
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});
it('keeps the role gate closed by default, for unconfirmed, mismatched origin, isolated and revoked users', async () => {
  vi.stubEnv('INKSETT_BILLING_ENABLED', '0');
  expect((await GET(req())).status).toBe(403);
  expect((await changePlan(req(price, 'PUT'))).status).toBe(403);
  vi.stubEnv('INKSETT_BILLING_ENABLED', '1');
  vi.stubEnv('PRINTLY_ISOLATED_TEST', '1');
  expect((await GET(req())).status).toBe(403);
  vi.stubEnv('PRINTLY_ISOLATED_TEST', '0');
  as('customer', false);
  expect((await GET(req())).status).toBe(403);
  as('shop_staff');
  expect((await GET(req())).status).toBe(403);
  as();
  expect((await changePlan(req(price, 'PUT', 'https://other.example.test'))).status).toBe(403);
  expect(state.rpc).not.toHaveBeenCalled();
  state.rpc
    .mockResolvedValueOnce({ data: false, error: null })
    .mockResolvedValueOnce({ data: null, error: new Error() });
  expect((await GET(req())).status).toBe(403);
  expect((await review(req(approval))).status).toBe(403);
  expect(state.rpc.mock.calls.map(([name]) => name)).toEqual(['inksett_can_bill', 'inksett_can_bill']);
});
it('uses only the signed-in full admin to change team grants', async () => {
  expect((await POST(req(grant))).status).toBe(403);
  as('admin');
  expect((await POST(req({ ...grant, actor: other }))).status).toBe(422);
  expect((await POST(req({ ...grant, target: user }))).status).toBe(422);
  expect((await POST(req(grant, 'POST', 'https://other.example.test'))).status).toBe(403);
  expect(state.rpc).not.toHaveBeenCalled();
  expect((await POST(req(grant))).status).toBe(200);
  expect(state.rpc).toHaveBeenCalledWith('inksett_set_billing', {
    p_actor: user,
    p_target: other,
    p_enabled: true,
    p_email: grant.email,
  });
  expect((await POST(req({ action: 'revoke', target: other }))).status).toBe(200);
  expect(state.rpc).toHaveBeenLastCalledWith('inksett_set_billing', {
    p_actor: user,
    p_target: other,
    p_enabled: false,
    p_email: '',
  });
});
it('never grants billing users maintenance, team, promotions, pilot or permanent powers', async () => {
  const gate = await GET(req());
  expect(await gate.json()).toEqual({ billingOnly: true });
  expect(gate.headers.get('cache-control')).toContain('no-store');
  expect((await changePlan(req(price, 'PUT'))).status).toBe(200);
  expect(state.rpc).toHaveBeenLastCalledWith('update_subscription_plan', {
    p_actor: user,
    p_expected_version: 1,
    p_changes: { upi_id: 'merchant@demo', monthly_paise: 15750 },
  });
  state.rpc.mockClear();
  for (const route of [POST, pilot, permanent, maintenance, offers])
    expect((await route(req(grant))).status).toBe(403);
  expect(state.rpc).not.toHaveBeenCalled();
});
it('requires human attestation and an independently entered matching reference, rejecting self-review', async () => {
  expect((await review(req({ ...approval, bank_checked: undefined }))).status).toBe(422);
  expect((await review(req({ ...approval, bank_reference: '999999999' }))).status).toBe(409);
  state.row.mockResolvedValueOnce({ data: { utr: '12345678', requested_by: user, status: 'submitted' } });
  expect((await review(req(approval))).status).toBe(409);
  expect(state.rpc.mock.calls.every(([name]) => name === 'inksett_can_bill')).toBe(true);
  expect((await review(req({ ...approval, actor: other }))).status).toBe(200);
  expect(state.rpc).toHaveBeenLastCalledWith('review_subscription_purchase', {
    p_actor: user,
    p_purchase_id: other,
    p_action: 'approve',
    p_note: '',
  });
});
it('allows only the owner to change the shop VPA; cannot forge the actor through optional fields', async () => {
  state.staff.mockResolvedValue({ isAdmin: false, user: { id: user }, shopIds: [other] });
  const request = (upi_id: string) => {
    const body = new FormData();
    body.append('payload', JSON.stringify({ upi_id, actor: other }));
    return new Request(site + '/api/shop/settings', { method: 'PUT', body });
  };
  state.row.mockResolvedValue({ data: { owner_id: other, upi_id: 'old@demo' } });
  expect((await shopSettings(request('new@demo'))).status).toBe(403);
  state.row.mockResolvedValue({ data: { owner_id: user, upi_id: 'old@demo' } });
  expect((await shopSettings(request('invalid'))).status).toBe(422);
  expect(state.rpc).not.toHaveBeenCalled();
  state.rpc.mockResolvedValue({ data: { duplicate_name: false, name_changed: false, old_photo_path: null } });
  expect((await shopSettings(request(' new@demo '))).status).toBe(200);
  expect(state.rpc).toHaveBeenCalledWith('inksett_update_receiver', {
    p_shop_id: other,
    p_actor: user,
    p_fields: { upi_id: 'new@demo' },
    p_photo_path: null,
  });
});
