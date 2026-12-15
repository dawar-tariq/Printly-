import { beforeEach, afterEach, expect, it, vi } from 'vitest';
// Retain the real Supabase query builder, session, membership, billing and PG code.
// Only Auth and PostgREST transport are local, deterministic fixtures.
const mock = vi.hoisted(() => ({ user: vi.fn(), transport: vi.fn() }));
vi.mock('@/lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient('https://fixture.invalid', 'synthetic', {
    global: { fetch: mock.transport },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return {
    createServerSupabase: async () => ({ auth: { getUser: mock.user } }),
    createAdminSupabase: () => db,
  };
});
import { GET as shopPg } from '@/app/api/shop/pg/route';
import { GET as adminPg, PUT as rename } from '@/app/api/admin/pg/route';
import { GET as readLabel } from '@/app/api/printly-pay/brand/route';
import {
  ISOLATED_TEST_SITE,
  ISOLATED_TEST_PROJECT,
  ISOLATED_TEST_SUPABASE,
} from '@/lib/isolated-test-environment.mjs';
import { cleanName, DEFAULT_BRAND, PER_KIND, PRACTICE_URL, type PgSnapshot } from './shared';

const origin = 'https://printly.example.test';
const uuid = (k: number) => k.toString(16).padStart(8, 'a') + '-5204-4281-8221-530049445620';
const shop = uuid(1),
  alt = uuid(2),
  owner = uuid(3),
  staff = uuid(4),
  unlinked = uuid(5),
  admin = uuid(6),
  billing = uuid(7);
const submit = (
  id: number,
  shop_id = shop,
  payment_status = 'submitted',
  status = 'draft',
  payment_method = 'upi',
) => ({
  id: uuid(id),
  shop_id,
  payment_status,
  status,
  payment_method,
  total_paise: 3505,
  created_at: '2026-04-05T10:30:00.000Z',
  utr: 'PRIVATE-REFERENCE',
  customer_phone: 'PRIVATE-PHONE',
  customer_name: 'PRIVATE-CUSTOMER',
});
const sub = (id: number, shop_id = shop, status = 'approved', amount_paise = 7700) => ({
  id: uuid(id),
  shop_id,
  status,
  amount_paise,
  term: 'monthly',
  created_at: '2026-04-01T05:00:00.000Z',
  review_note: 'PRIVATE-NOTE',
  utr: 'PRIVATE-UTR',
});
const get = (suffix = '', headers?: HeadersInit) =>
  new Request(origin + '/api/shop/pg' + suffix, { headers });
const change = (body: unknown = { name: 'New Name', version: 2 }, headers: Record<string, string> = {}) =>
  new Request(origin + '/api/admin/pg', {
    method: 'PUT',
    headers: { origin, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
const login = (id: string | null, confirmed = true) =>
  mock.user.mockResolvedValue({
    data: { user: id ? { id, email_confirmed_at: confirmed ? '2024-01-01T00:00:00Z' : null } : null },
    error: null,
  });
const access = () => {
  vi.stubEnv('INKSETT_BILLING_ENABLED', '1');
  vi.stubEnv('NEXT_PUBLIC_INKSETT_BILLING', '1');
};
const branding = () => vi.stubEnv('PRINTLY_PAY_BRAND_ENABLED', '1');
const seen = (table: string) => queries.some((q) => q.table === table);
const pgTables = () => seen('orders') || seen('subscription_purchases') || seen('subscription_plan');
const result = async (res: Response) => {
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toContain('private, no-store');
  expect(res.headers.get('access-control-allow-origin')).toBeNull();
  const json = await res.text();
  expect(json).not.toContain('PRIVATE-');
  return JSON.parse(json) as PgSnapshot;
};
type Row = Record<string, unknown>;
let tables: Record<string, Row[]>,
  queries: { table: string; params: URLSearchParams; body?: Row }[],
  deniedTable: string,
  ignoreScope: boolean,
  grant: boolean,
  problem: string;
beforeEach(() => {
  vi.clearAllMocks();
  for (const env of [
    'PRINTLY_ISOLATED_TEST',
    'NEXT_PUBLIC_PRINTLY_ISOLATED_TEST',
    'INKSETT_BILLING_ENABLED',
    'NEXT_PUBLIC_INKSETT_BILLING',
    'PRINTLY_PAY_BRAND_ENABLED',
    'VERCEL_ENV',
    'NEXT_PUBLIC_VERCEL_ENV',
    'VERCEL_PROJECT_ID',
    'VERCEL_PROJECT_PRODUCTION_URL',
  ])
    vi.stubEnv(env, '0');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', origin);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://fixture.invalid');
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_PAY_DASHBOARD', '1');
  vi.stubEnv('PRINTLY_PAY_DASHBOARD_ENABLED', '1');
  tables = {
    profiles: [owner, staff, unlinked, admin, billing].map((id) => ({
      id,
      full_name: 'Sample User',
      email: 'PRIVATE-EMAIL',
      role: id === admin ? 'admin' : [owner, staff].includes(id) ? 'shop_staff' : 'customer',
    })),
    shop_staff: [
      { shop_id: shop, user_id: owner },
      { shop_id: shop, user_id: staff },
    ],
    shops: [
      {
        id: shop,
        owner_id: owner,
        name: 'Shop A',
        upi_id: 'shop@demo',
        kyc_status: 'approved',
        status: 'active',
      },
      {
        id: alt,
        owner_id: uuid(8),
        name: 'Shop B',
        upi_id: 'PRIVATE-OTHER',
        kyc_status: 'approved',
        status: 'active',
      },
    ],
    shop_subscriptions: [
      { shop_id: shop, term: 'monthly', expires_at: '2099-04-01T00:00:00Z', is_permanent: false },
    ],
    subscription_plan: [{ id: true, upi_id: 'platform@demo', payee_name: 'Platform' }],
    orders: [
      submit(11),
      submit(12, alt, 'confirmed', 'queued'),
      submit(13, shop, 'pending', 'draft', 'cod'),
      submit(14, shop, 'submitted', 'cancelled'),
    ],
    subscription_purchases: [sub(15), sub(16, alt, 'submitted'), sub(17, shop, 'approved', 0)],
    printly_pay_brand: [{ singleton: true, display_name: 'Paper Pay', version: 2 }],
  };
  queries = [];
  deniedTable = '';
  problem = '';
  ignoreScope = false;
  grant = true;
  login(owner);
  mock.transport.mockImplementation(async (input: string | URL | Request, options: RequestInit) => {
    const url = new URL(String(input));
    const table = url.pathname.split('/rest/v1/')[1];
    const params = url.searchParams;
    queries.push({ table, params, body: options.body ? JSON.parse(String(options.body)) : undefined });
    if (table === 'rpc/inksett_can_bill') return Response.json(grant);
    if (table === 'rpc/printly_pay_set_brand')
      return problem ? Response.json({ message: problem }, { status: 400 }) : Response.json(3);
    if (!tables[table] || table === deniedTable || options.method !== 'GET')
      return Response.json({ message: 'PRIVATE-DIAGNOSTIC' }, { status: 400 });
    let rows = tables[table];
    for (const [k, v] of params) {
      if (k === 'shop_id' && ignoreScope && table === 'orders') continue;
      if (v.startsWith('eq.')) rows = rows.filter((r) => String(r[k]) === v.slice(3));
      if (v.startsWith('gt.')) rows = rows.filter((r) => Number(r[k]) > Number(v.slice(3)));
      if (v.startsWith('in.(')) rows = rows.filter((r) => v.slice(4, -1).split(',').includes(String(r[k])));
    }
    const cols = params.get('select')!.split(',');
    rows = rows
      .slice(0, Number(params.get('limit') || 999))
      .map((row) => Object.fromEntries(cols.map((col) => [col, row[col]])));
    const single = new Headers(options.headers).get('accept')?.includes('object+json');
    return Response.json(single ? (rows[0] ?? null) : rows);
  });
});
afterEach(() => vi.unstubAllEnvs());

it.each([
  ['NEXT_PUBLIC_PRINTLY_PAY_DASHBOARD', '0'],
  ['PRINTLY_PAY_DASHBOARD_ENABLED', '0'],
  ['VERCEL_ENV', 'preview'],
  ['NEXT_PUBLIC_VERCEL_ENV', 'preview'],
  ['VERCEL_PROJECT_ID', ISOLATED_TEST_PROJECT],
  ['PRINTLY_ISOLATED_TEST', '1'],
  ['NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '1'],
  ['NEXT_PUBLIC_SUPABASE_URL', ISOLATED_TEST_SUPABASE],
  ['NEXT_PUBLIC_SITE_URL', ISOLATED_TEST_SITE],
  ['NEXT_PUBLIC_SITE_URL', PRACTICE_URL],
  ['NEXT_PUBLIC_SITE_URL', 'http://unsafe.invalid'],
  ['NEXT_PUBLIC_SITE_URL', ''],
])('closes PG before any auth or data calls: %s=%s', async (k, v) => {
  vi.stubEnv(k, v);
  const url = k === 'NEXT_PUBLIC_SITE_URL' && v ? v : origin;
  const req = new Request(new URL('/api/shop/pg', url));
  expect((await shopPg(req)).status).toBe(404);
  expect((await adminPg(req)).status).toBe(404);
  expect((await readLabel(req)).status).toBe(404);
  expect(mock.user).not.toHaveBeenCalled();
  expect(queries).toEqual([]);
});
it('rejects foreign hosts, sibling origins, unexpected selectors and repeated filters', async () => {
  for (const headers of [
    { origin: PRACTICE_URL.slice(0, -1) },
    { host: 'wrong.example.test' },
    { 'sec-fetch-site': 'same-site' },
    { 'sec-fetch-site': 'cross-site' },
  ] as Record<string, string>[]) {
    expect((await shopPg(get('', headers))).status).toBe(404);
  }
  for (const suffix of ['?role=admin', '?shop_id=' + alt, '?review=1&review=1', '?pg=1'])
    expect((await adminPg(get(suffix))).status).toBe(422);
  expect(mock.user).not.toHaveBeenCalled();
  expect(queries).toEqual([]);
});
it('returns no records when signed out or when a member is not the owner', async () => {
  login(null);
  expect((await adminPg(get())).status).toBe(401);
  expect((await shopPg(get())).status).toBe(401);
  for (const id of [staff, unlinked, admin]) {
    login(id);
    expect((await shopPg(get())).status).toBe(403);
  }
  login(owner);
  expect((await adminPg(get())).status).toBe(403);
  expect(pgTables()).toBe(false);
});
it('reads only the signed-in owner’s positive UPI rows and separate platform charges, no extra tables needed', async () => {
  const report = await result(await shopPg(get()));
  expect(report).toMatchObject({
    portal: 'shop',
    shop: { active: true, name: 'Shop A', upi: 'shop@demo' },
    platform: { name: 'Platform', upi: 'platform@demo' },
    viewer: 'Sample User',
    brand: DEFAULT_BRAND,
    editVersion: null,
    limited: false,
    review: false,
  });
  expect(report.payments.map((r) => r.status)).toEqual(['In review', 'Closed', 'Confirmed']);
  expect(report.payments[0]).toMatchObject({
    orderPath: '/shop/orders/' + uuid(11),
    shop: 'Shop A',
    amount: 3505,
    kind: 'order',
  });
  expect(report.payments[2]).toMatchObject({
    kind: 'subscription',
    term: 'Monthly',
    amount: 7700,
    orderPath: null,
  });
  for (const t of ['orders', 'subscription_purchases']) {
    const q = queries.find((x) => x.table === t)!.params;
    expect(q.get('shop_id')).toBe('eq.' + shop);
    expect(q.get('limit')).toBe(String(PER_KIND + 1));
    expect(q.get('order')).toBe('created_at.desc,id.desc');
    expect(q.get('select')).not.toMatch(/utr|email|phone|file|customer|note|token/);
  }
  expect(seen('printly_pay_brand')).toBe(false);
  expect(queries.some((q) => q.body)).toBe(false);
});
it('rejects a mismatched shop returned by the data layer', async () => {
  ignoreScope = true;
  const res = await shopPg(get());
  expect(res.status).toBe(403);
  expect(await res.text()).not.toContain('Shop B');
});
it.each(['expired', 'missing', 'invalid-date', 'paused', 'suspended', 'kyc'])(
  'returns subscription-only view to the restricted owner: %s',
  async (mode) => {
    if (mode === 'expired') tables.shop_subscriptions[0].expires_at = '2020-03-01T00:00:00Z';
    if (mode === 'missing') tables.shop_subscriptions = [];
    if (mode === 'invalid-date') tables.shop_subscriptions[0].expires_at = 'invalid';
    if (mode === 'kyc') tables.shops[0].kyc_status = 'pending';
    if (['paused', 'suspended'].includes(mode)) tables.shops[0].status = mode;
    const report = await result(await shopPg(get()));
    expect(report.shop).toMatchObject({ active: false, upi: null });
    expect(report.payments.map((p) => p.kind)).toEqual(['subscription']);
    expect(seen('orders')).toBe(false);
  },
);
it('does not fall through to a different membership when the selected one is restricted', async () => {
  tables.shop_staff.push({ user_id: owner, shop_id: alt });
  tables.shops[1].owner_id = owner;
  tables.shop_subscriptions = [{ shop_id: alt, is_permanent: true }];
  const report = await result(await shopPg(get()));
  expect(report.shop).toMatchObject({ active: false, name: 'Shop A' });
  expect(seen('orders')).toBe(false);
});
it('supports explicitly permanent owners and filters to open reports before limiting', async () => {
  tables.shop_subscriptions = [{ shop_id: shop, is_permanent: true }];
  tables.orders.unshift(...Array.from({ length: 60 }, (_, i) => submit(50 + i, shop, 'confirmed', 'queued')));
  const report = await result(await shopPg(get('?review=1')));
  expect(report.shop).toMatchObject({ access: 'Permanent', active: true });
  expect(report.review).toBe(true);
  expect(report.payments.map((p) => p.status)).toEqual(['In review']);
  expect((await result(await shopPg(get()))).limited).toBe(true);
});
it('splits cross-shop super admin activity without exposing contacts, shop VPAs, tracking IDs or raw reports', async () => {
  login(admin);
  branding();
  const report = await result(await adminPg(get()));
  expect(report).toMatchObject({ portal: 'admin', shop: null, editVersion: 2, brand: 'Paper Pay' });
  expect(report.payments).toHaveLength(5);
  expect(report.payments.map((r) => r.shop)).toContain('Shop B');
  expect(report.payments.every((p) => p.orderPath === null)).toBe(true);
  expect(JSON.stringify(report)).not.toMatch(/shop@demo|5204-4281/);
  const review = await result(await adminPg(get('?review=1')));
  expect(review.payments.map((r) => r.status)).toEqual(['In review', 'In review']);
});
it('requires a current dedicated billing grant; never loads orders or allows delegates to edit branding', async () => {
  login(billing);
  branding();
  expect((await adminPg(get())).status).toBe(403);
  access();
  login(billing, false);
  expect((await adminPg(get())).status).toBe(403);
  login(billing);
  const report = await result(await adminPg(get()));
  expect(report).toMatchObject({ portal: 'billing', editVersion: null });
  expect(report.payments.map((p) => p.kind)).toEqual(['subscription', 'subscription']);
  expect(seen('orders')).toBe(false);
  expect((await rename(change())).status).toBe(403);
  expect(seen('rpc/printly_pay_set_brand')).toBe(false);
  grant = false;
  expect((await adminPg(get())).status).toBe(403);
});
it.each([
  'shop_staff',
  'shop_subscriptions',
  'orders',
  'shops',
  'subscription_purchases',
  'subscription_plan',
  'printly_pay_brand',
])('fails closed without diagnostics or partial totals on %s read failure', async (t) => {
  branding();
  deniedTable = t;
  const res = await shopPg(get());
  expect(res.status).toBe(503);
  expect(await res.text()).not.toMatch(/PRIVATE|Shop A|platform@demo/);
});
it('rejects unsafe amounts instead of silently adding them', async () => {
  tables.orders[0].total_paise = 5.3;
  expect((await shopPg(get())).status).toBe(503);
});
it('publishes exactly a display name; no user lookup or extra data', async () => {
  login(null);
  expect(await (await readLabel(get())).json()).toEqual({ name: DEFAULT_BRAND });
  expect(queries).toHaveLength(0);
  branding();
  expect(await (await readLabel(get())).json()).toEqual({ name: 'Paper Pay' });
  expect(mock.user).not.toHaveBeenCalled();
  expect(pgTables()).toBe(false);
});
it('keeps writing off by default, checks administrator role, exact origin, JSON, size and field allowlist', async () => {
  expect((await rename(change())).status).toBe(404);
  branding();
  login(null);
  expect((await rename(change())).status).toBe(401);
  login(owner);
  expect((await rename(change())).status).toBe(403);
  login(admin);
  for (const h of [
    { origin: 'null' },
    { origin: 'https://elsewhere.example.test' },
    { 'content-type': 'text/plain' },
    { 'sec-fetch-site': 'same-site' },
  ] as Record<string, string>[]) {
    expect((await rename(change(undefined, h))).status).toBe(404);
  }
  for (const body of [
    { name: 'X', version: 0, upi_id: 'no@demo' },
    { name: 'X', version: -1 },
    { name: 'x'.repeat(1500), version: 2 },
    { name: '<b>Unsafe</b>', version: 2 },
    { name: 'Q' },
  ])
    expect((await rename(change(body))).status).toBe(422);
  expect(seen('rpc/printly_pay_set_brand')).toBe(false);
});
it('serializes label edits through the single brand RPC and reports conflicts and revocation', async () => {
  login(admin);
  branding();
  const res = await rename(change({ name: '  Paper    Club ', version: 2 }));
  expect(await res.json()).toEqual({ name: 'Paper Club', version: 3 });
  expect(queries.filter((q) => q.body).map((q) => q.body)).toEqual([
    { p_actor: admin, p_expected: 2, p_name: 'Paper Club' },
  ]);
  problem = 'PG_BRAND_STALE';
  expect((await rename(change())).status).toBe(409);
  problem = 'PG_ADMIN_REQUIRED';
  expect((await rename(change())).status).toBe(403);
  problem = 'PRIVATE-DB';
  const fail = await rename(change());
  expect(fail.status).toBe(503);
  expect(await fail.text()).not.toMatch(/PRIVATE/);
});
it('supports multilingual labels but not links, bank IDs, bidi overrides or controls', () => {
  expect(cleanName('  कागज़   Pay  ')).toBe('कागज़ Pay');
  expect(cleanName('قلم')).toBe('قلم');
  expect(cleanName('a'.repeat(36))).toHaveLength(36);
  for (const s of [
    '',
    '!!!',
    '\u202eText',
    'Text\u2066',
    'A\u0000',
    'x'.repeat(37),
    'upi://pay',
    'x@y',
    'www.site.test',
    'site.test',
    '<img>',
    'A\nB',
    null,
  ])
    expect(cleanName(s)).toBeNull();
});
