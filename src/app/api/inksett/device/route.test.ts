import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { hash } from '@/lib/inksett-device.mjs';
// Exercise the real Next routes, JSON signatures and Supabase request builder against synthetic HTTP responses only.
const auth = vi.hoisted(() => ({ use: vi.fn(), session: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ createAdminSupabase: auth.use, createServerSupabase: vi.fn() }));
vi.mock('@/lib/api', async (load) => ({
  ...(await load<typeof import('@/lib/api')>()),
  getStaffContext: auth.session,
}));
import { POST } from './route';
import { POST as link } from '../link/route';
import { POST as mail } from '../gmail/route';
import { GET as callback } from '../gmail/callback/route';
import { demoCredit } from '@/lib/inksett-mail/credit-email.mjs';
import { randomBytes } from 'node:crypto';
const vault = new Map<string, Record<string, unknown>>();
let conflict = false;
const device = randomUUID(),
  user = randomUUID(),
  shop = randomUUID(),
  order = randomUUID();
const keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const key = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const request = (body: object, signature?: string) => {
  const raw = JSON.stringify(body);
  return new Request('https://inksett.invalid/api/inksett/device', {
    method: 'POST',
    body: raw,
    headers: {
      'content-type': 'application/json',
      'x-inksett-signature':
        signature || sign('sha256', Buffer.from('inksett/1\n' + raw), keys.privateKey).toString('base64'),
    },
  });
};
const packet = (op: string, data: object = {}) => ({
  ts: Date.now(),
  nonce: randomUUID(),
  op,
  ...(op === 'pair' ? {} : { deviceId: device }),
  ...data,
});
let paired: Record<string, unknown> | null;
let accountRole: string;
let isOwner: boolean;
const reportedAt = new Date().toISOString();
const nonces = new Set();
const decisions: Record<string, unknown>[] = [];
const api = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  if (url.origin !== 'https://db.invalid') throw Error('no network');
  const q = url.searchParams;
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const method = init?.method || 'GET';
  const single = (r: unknown) => Response.json(r ? [r] : []);
  const empty = () => new Response(null, { status: 204 });
  switch (url.pathname.slice('/rest/v1/'.length)) {
    case 'inksett_devices':
      if (method === 'DELETE') {
        paired = null;
        return empty();
      }
      if (method === 'POST') {
        paired = { ...body, id: device };
        return empty();
      }
      if (method === 'PATCH') {
        if (q.has('code_hash') && (!paired?.code_hash || q.get('code_hash') !== 'eq.' + paired.code_hash))
          return single(null);
        if (paired) Object.assign(paired, body);
      }
      return single(paired);
    case 'inksett_nonces':
      if (method === 'DELETE') return empty();
      if (nonces.has(body.nonce_hash)) return Response.json({ code: '23505' }, { status: 409 });
      nonces.add(body.nonce_hash);
      return empty();
    case 'profiles':
      return single({ role: accountRole });
    case 'shops':
      if (
        (q.has('owner_id') && (!isOwner || q.get('owner_id') !== 'eq.' + user)) ||
        q.get('id') !== 'eq.' + shop
      )
        return single(null);
      return single({
        name: 'Test',
        owner_id: isOwner ? user : randomUUID(),
        status: 'active',
        upi_id: 'frozen@dummy',
      });
    case 'subscription_plan':
      return single({ upi_id: 'admin@dummy' });
    case 'inksett_mail': {
      if (method === 'POST') {
        vault.set(body.account, body);
        return single({ version: body.version });
      }
      const id = q.get('account')?.slice(3) || '';
      const current = vault.get(id);
      if (
        !current ||
        q.get('actor_id') !== 'eq.' + current.actor_id ||
        (q.has('version') && q.get('version') !== 'eq.' + current.version)
      )
        return single(null);
      if (method === 'PATCH') Object.assign(current, body);
      if (method === 'DELETE') vault.delete(id);
      return single(current);
    }
    case 'rpc/inksett_mail_conflicts':
      return Response.json(conflict ? [order] : []);
    case 'shop_staff':
      return single({ shop_id: shop });
    case 'orders':
      if (q.get('shop_id') !== 'eq.' + shop || q.get('payment_status') !== 'eq.submitted')
        throw Error('Unscoped query');
      return single({
        id: order,
        total_paise: 4800,
        utr: '112233445566',
        created_at: reportedAt,
        updated_at: reportedAt,
      });
    case 'payments':
      return single({
        order_id: order,
        amount_paise: 4800,
        utr: '112233445566',
        raw: { checkout_upi_id: 'frozen@dummy' },
      });
    case 'subscription_purchases':
      return single({
        id: order,
        amount_paise: 4900,
        upi_id: 'admin@dummy',
        utr: '998877665544',
        created_at: reportedAt,
        submitted_at: reportedAt,
      });
    case 'rpc/inksett_approve':
      decisions.push(body);
      return Response.json(true);
    default:
      throw Error('Unexpected fixture request');
  }
});
beforeEach(() => {
  paired = null;
  vault.clear();
  conflict = false;
  vi.stubEnv('INKSETT_GMAIL_ENABLED', '0');
  isOwner = true;
  accountRole = 'shop_staff';
  nonces.clear();
  decisions.length = 0;
  vi.stubEnv('INKSETT_DESK_ENABLED', '1');
  vi.stubEnv('PRINTLY_ISOLATED_TEST', '0');
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '0');
  vi.stubEnv('INKSETT_DESK_APPROVALS', '0');
  const admin = createClient('https://db.invalid', 'fixture', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: api as typeof fetch },
  });
  auth.use.mockReturnValue(admin);
  auth.session.mockImplementation(async () => ({
    isAdmin: accountRole === 'admin',
    admin,
    allShopIds: [shop],
    user: { id: user },
    profile: { role: accountRole },
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const makeCode = async (shopId: string | null = shop) => {
  const result = await link(request({ shopId, action: 'create' }));
  expect(result.status).toBe(200);
  return (await result.json()).code;
};
const arm = async (shopId: string | null = shop) => {
  const code = await makeCode(shopId);
  expect(paired?.code_hash).toBe(hash('pair:' + code));
  const pairing = packet('pair', { code, key });
  const result = await POST(request(pairing));
  expect(result.status).toBe(200);
  expect((await POST(request(pairing))).status).toBe(403);
  return result.json();
};
const approval = () =>
  packet('confirm', {
    orderId: order,
    amount: 4800,
    upi: 'frozen@dummy',
    checked: true,
    reference: '1122-3344-5566',
  });
it('disables pairing and phone actions on the isolated site and with the flags off', async () => {
  vi.stubEnv('PRINTLY_ISOLATED_TEST', '1');
  expect((await POST(request(packet('inbox')))).status).toBe(403);
  expect((await link(request({ shopId: shop, action: 'create' }))).status).toBe(404);
  vi.stubEnv('PRINTLY_ISOLATED_TEST', '0');
  vi.stubEnv('INKSETT_DESK_ENABLED', '0');
  expect((await POST(request(packet('inbox')))).status).toBe(403);
  expect(api).not.toHaveBeenCalled();
});
it('pins the shop and rejects cross-shop access, edits, replay, server-only approval upgrades and revoked members', async () => {
  expect((await link(request({ shopId: null, action: 'create' }))).status).toBe(403);
  expect((await link(request({ shopId: randomUUID(), action: 'create' }))).status).toBe(403);
  expect((await arm()).canApprove).toBe(false);
  const msg = packet('inbox');
  const inbox = await POST(request(msg));
  expect(inbox.status).toBe(200);
  const result = await inbox.json();
  expect(result.rows[0].upi).toBe('frozen@dummy');
  expect(result.rows[0]).not.toHaveProperty('raw');
  expect((await POST(request(msg))).status).toBe(409);
  expect((await POST(request(packet('inbox'), 'invalid'))).status).toBe(403);
  expect((await POST(request(packet('inbox', { shopId: randomUUID() })))).status).toBe(403);
  vi.stubEnv('INKSETT_DESK_APPROVALS', '1');
  expect((await POST(request(approval()))).status).toBe(403);
  expect(decisions).toHaveLength(0);
  isOwner = false;
  expect((await POST(request(packet('inbox')))).status).toBe(403);
});
it('uses the locked RPC only after an approved enrollment, fresh signature and human attestation', async () => {
  vi.stubEnv('INKSETT_DESK_APPROVALS', '1');
  expect((await arm()).canApprove).toBe(true);
  expect((await POST(request({ ...approval(), checked: false }))).status).toBe(403);
  expect((await POST(request(approval()))).status).toBe(200);
  expect(decisions).toEqual([
    {
      p_device: device,
      p_id: order,
      p_paise: 4800,
      p_payee: 'frozen@dummy',
      p_ref: '112233445566',
      p_checked: true,
    },
  ]);
  expect((await POST(request(packet('unlink')))).status).toBe(200);
  expect((await POST(request(packet('inbox')))).status).toBe(403);
});
it('a platform admin sees only submitted subscription purchases', async () => {
  accountRole = 'admin';
  expect((await link(request({ shopId: shop, action: 'create' }))).status).toBe(403);
  expect((await arm(null)).kind).toBe('subscription');
  const result = await (await POST(request(packet('inbox')))).json();
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0].upi).toBe('admin@dummy');
  expect(result.rows[0].amount).toBe(4900);
  expect(api.mock.calls.some(([url]) => String(url).includes('/orders?'))).toBe(false);
});
const site = 'https://inksett.invalid',
  sender = 'credits@bank.example',
  mailbox = 'private@inbox.example';
const sendMail = (b: object, origin = site) =>
  mail(
    new Request(site + '/api/inksett/gmail', {
      method: 'POST',
      body: JSON.stringify(b),
      headers: { 'content-type': 'application/json', origin },
    }),
  );
const startMail = { shopId: shop, action: 'connect', sender, consent: true };
function enableMail() {
  const grant = 'test-grant-' + randomUUID();
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', site);
  vi.stubEnv('INKSETT_GMAIL_ENABLED', '1');
  vi.stubEnv('INKSETT_GMAIL_CLIENT_ID', 'fixture.apps.googleusercontent.com');
  vi.stubEnv('INKSETT_GMAIL_CLIENT_SECRET', 'fixture');
  vi.stubEnv('INKSETT_GMAIL_SENDERS', sender);
  vi.stubEnv('INKSETT_GMAIL_KEY', randomBytes(32).toString('hex'));
  const google = vi.fn(async (input: string) => {
    const url = new URL(input);
    if (url.origin === 'https://oauth2.googleapis.com' && url.pathname === '/token')
      return Response.json({
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        refresh_token: grant,
        access_token: 'token',
      });
    if (url.origin === 'https://oauth2.googleapis.com' && url.pathname === '/revoke') return new Response('');
    if (url.origin !== 'https://gmail.googleapis.com') throw Error('no network');
    if (url.pathname.endsWith('/profile')) return Response.json({ emailAddress: mailbox });
    if (url.pathname.endsWith('/messages')) return Response.json({ messages: [{ id: 'a123' }] });
    if (url.pathname.endsWith('/messages/a123')) {
      const platform = accountRole === 'admin';
      return Response.json({
        id: 'a123',
        ...demoCredit(
          {
            amount: platform ? 4900 : 4800,
            reference: platform ? '998877665544' : '112233445566',
            reported: Date.now(),
          },
          { sender, mailbox, upi: platform ? 'admin@dummy' : 'frozen@dummy' },
        ),
      });
    }
    throw Error('no network');
  });
  vi.stubGlobal('fetch', google);
  return { grant, google };
}
async function authoriseMail(shopId: string | null) {
  const res = await sendMail({ ...startMail, shopId });
  expect(res.status).toBe(200);
  const { url } = await res.json(),
    q = new URL(url).searchParams;
  expect(q.get('scope')).toBe('https://www.googleapis.com/auth/gmail.readonly');
  const cookie = res.headers.get('set-cookie')?.split(';')[0] || '';
  const callbackRequest = (cookies = '') =>
    new Request(q.get('redirect_uri') + '?state=' + q.get('state') + '&code=fixture', {
      headers: { cookie: cookies },
    });
  expect((await callback(callbackRequest())).headers.get('location')).toContain('done=0');
  return () => callback(callbackRequest(cookie));
}
it('gates mail by flag, origin, isolated test site, verified owner, approved sender and explicit consent', async () => {
  expect((await sendMail(startMail)).status).toBe(404);
  const { google } = enableMail();
  vi.stubEnv('PRINTLY_ISOLATED_TEST', '1');
  expect((await sendMail(startMail)).status).toBe(404);
  vi.stubEnv('PRINTLY_ISOLATED_TEST', '0');
  expect((await sendMail(startMail, 'https://other.invalid')).status).toBe(403);
  expect((await sendMail({ ...startMail, consent: false })).status).toBe(422);
  expect((await sendMail({ ...startMail, sender: 'another@bank.example' })).status).toBe(422);
  expect((await sendMail({ ...startMail, shopId: null })).status).toBe(403);
  expect((await sendMail({ ...startMail, shopId: randomUUID() })).status).toBe(403);
  isOwner = false;
  expect((await sendMail(startMail)).status).toBe(403);
  expect(google).not.toHaveBeenCalled();
  expect(vault.size).toBe(0);
});
it('requires the original authenticated receiver at Google callback time', async () => {
  const { google } = enableMail();
  const finish = await authoriseMail(shop);
  isOwner = false;
  expect((await finish()).headers.get('location')).toContain('done=0');
  expect(google).not.toHaveBeenCalled();
});
for (const isAdmin of [false, true])
  it(`provides ${isAdmin ? 'subscription' : 'shop'} email hints to the authenticated web inbox and signed phone only, never an approval`, async () => {
    const { grant } = enableMail();
    accountRole = isAdmin ? 'admin' : 'shop_staff';
    const shopId = isAdmin ? null : shop;
    const phone = await arm(shopId);
    expect(phone.canApprove).toBe(false);
    const finish = await authoriseMail(shopId);
    expect((await finish()).headers.get('location')).toContain('done=1');
    expect((await finish()).headers.get('location')).toContain('done=0');
    const result = await sendMail({ action: 'check', shopId });
    expect(result.status).toBe(200);
    const state = await result.json();
    expect(state.connected).toBe(true);
    expect(state.hints[order]).toBe('matched');
    expect(state.pendingRows).toHaveLength(1);
    expect(state.pendingRows[0].reviewPath).toContain(
      isAdmin ? '/admin/subscriptions#inksett-' : '/shop/recovery/',
    );
    expect(JSON.stringify([state, ...vault.values()])).not.toContain(grant);
    expect(JSON.stringify([state, ...vault.values()])).not.toContain(mailbox);
    const read = async () => (await POST(request(packet('inbox')))).json();
    const r = await read();
    expect(r.rows[0].mailHint).toBe('matched');
    expect(r.gmail.connected).toBe(true);
    expect(JSON.stringify(r)).not.toContain(sender);
    conflict = true;
    expect((await read()).rows[0].mailHint).toBe('ambiguous');
    expect((await sendMail({ action: 'disconnect', shopId })).status).toBe(200);
    expect(vault.size).toBe(0);
    expect((await read()).gmail.connected).toBe(false);
    expect(decisions).toHaveLength(0);
  });
