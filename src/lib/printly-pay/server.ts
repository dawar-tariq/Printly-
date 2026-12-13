import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionProfile, getStaffContext } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';
import { delegated } from '@/lib/inksett-billing';
import { readBodyBytes } from '@/lib/request-body';
import { subscriptionState, termLabel, type SubscriptionTerm } from '@/lib/subscription';
import {
  ISOLATED_TEST_PROJECT,
  ISOLATED_TEST_SITE,
  ISOLATED_TEST_SUPABASE,
} from '@/lib/isolated-test-environment.mjs';
import {
  cleanName,
  DEFAULT_BRAND,
  PER_KIND,
  pgUiOn,
  PRACTICE_URL,
  type PgPayment,
  type PgSnapshot,
  type Portal,
} from './shared';

type Store = ReturnType<typeof createAdminSupabase>;
const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  Vary: 'Cookie, Origin',
};
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });
const unavailable = () => reply({ error: 'Dashboard unavailable. Try again.' }, 503);
const denied = () => reply({ error: 'This account cannot access that dashboard.' }, 403);
const closed = () => reply({ error: 'Not available.' }, 404);
const sessionRequired = () => reply({ error: 'Sign in to Printly first.' }, 401);
const branded = () => process.env.PRINTLY_PAY_BRAND_ENABLED === '1';

export function pgEnabled() {
  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
  if (
    !pgUiOn() ||
    process.env.PRINTLY_PAY_DASHBOARD_ENABLED !== '1' ||
    !site ||
    process.env.VERCEL_ENV === 'preview' ||
    process.env.PRINTLY_ISOLATED_TEST === '1' ||
    process.env.VERCEL_PROJECT_ID === ISOLATED_TEST_PROJECT ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL === new URL(ISOLATED_TEST_SITE).host ||
    site === ISOLATED_TEST_SITE ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') === ISOLATED_TEST_SUPABASE ||
    site + '/' === PRACTICE_URL ||
    site === 'https://inksett-demo.vercel.app'
  )
    return false;
  try {
    const u = new URL(site);
    return (
      u.origin === site &&
      (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)))
    );
  } catch {
    return false;
  }
}

function trusted(req: Request) {
  if (!pgEnabled()) return false;
  const site = new URL(process.env.NEXT_PUBLIC_SITE_URL!);
  const host = (req.headers.get('host') || new URL(req.url).host).toLowerCase();
  const origin = req.headers.get('origin');
  return (
    host === site.host &&
    ['none', 'same-origin'].includes(req.headers.get('sec-fetch-site') || 'same-origin') &&
    (req.method === 'GET'
      ? origin === null || origin === site.origin
      : origin === site.origin && /^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') || ''))
  );
}

async function brand(db: Store) {
  if (!branded()) return { name: DEFAULT_BRAND, version: null };
  const { error, data } = await db
    .from('printly_pay_brand')
    .select('display_name,version')
    .eq('singleton', true)
    .single();
  const name = cleanName(data?.display_name);
  if (error || !name || !Number.isSafeInteger(data?.version) || data.version < 0)
    throw new Error('Brand unavailable');
  return { name, version: data.version as number };
}

// Deliberately public: just the approved display string for customer checkout.
// No Auth lookup, receiver, VPA, actor or version in this response.
export async function publicName(req: Request) {
  if (!trusted(req) || new URL(req.url).search) return closed();
  try {
    return reply({ name: branded() ? (await brand(createAdminSupabase())).name : DEFAULT_BRAND });
  } catch {
    return unavailable();
  }
}

const update = z
  .object({ name: z.string().max(72), version: z.number().int().min(0).max(2147483646) })
  .strict();
export async function changeBrand(req: Request) {
  if (!trusted(req) || !branded() || new URL(req.url).search) return closed();
  try {
    const session = await getSessionProfile();
    if (!session) return sessionRequired();
    if (session.profile?.id !== session.user.id || session.profile?.role !== 'admin') return denied();
    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBodyBytes(req, 1024)));
    } catch {
      return reply({ error: 'Invalid request.' }, 422);
    }
    const parsed = update.safeParse(body);
    const name = parsed.success ? cleanName(parsed.data.name) : null;
    if (!parsed.success || !name)
      return reply({ error: 'Choose a plain display name of up to 36 characters.' }, 422);
    const { error, data } = await createAdminSupabase().rpc('printly_pay_set_brand', {
      p_actor: session.user.id,
      p_expected: parsed.data.version,
      p_name: name,
    });
    if (error?.message?.includes('PG_BRAND_STALE'))
      return reply({ error: 'Another admin saved a change. Refresh before editing.' }, 409);
    if (error?.message?.includes('PG_ADMIN_REQUIRED')) return denied();
    if (error || data !== parsed.data.version + 1) return unavailable();
    return reply({ name, version: data });
  } catch {
    return unavailable();
  }
}

// This is a bounded projection of the existing ledgers. The browser cannot select
// a shop, role or amount. Never copy contacts, files, UTRs or raw gateway payloads.
async function loadLedger(
  db: Store,
  portal: Portal,
  actor: string,
  viewer: string,
  review: boolean,
  scope?: { id: string; active: boolean; access: string; expiry: string | null },
) {
  const owner = portal === 'shop';
  if (owner !== !!scope) return denied();
  let shop: PgSnapshot['shop'] = null;
  if (scope) {
    const { error, data } = await db
      .from('shops')
      .select('id,owner_id,name,upi_id,status,kyc_status')
      .eq('id', scope.id)
      .eq('owner_id', actor)
      .maybeSingle();
    if (error) return unavailable();
    if (!data || data.owner_id !== actor || data.id !== scope.id) return denied();
    const active = scope.active && data.status === 'active' && data.kyc_status === 'approved';
    shop = {
      name: data.name,
      upi: active ? data.upi_id : null,
      active,
      access: scope.access,
      expiry: scope.expiry,
    };
  }
  const includeOrders = portal === 'admin' || shop?.active === true;
  async function orders() {
    if (!includeOrders) return { data: [], error: null };
    let q = db
      .from('orders')
      .select('id,shop_id,status,payment_status,total_paise,created_at')
      .eq('payment_method', 'upi')
      .gt('total_paise', 0);
    if (scope) q = q.eq('shop_id', scope.id);
    if (review) q = q.eq('payment_status', 'submitted').eq('status', 'draft');
    return q
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(PER_KIND + 1);
  }
  async function subscriptions() {
    let q = db
      .from('subscription_purchases')
      .select('id,shop_id,term,status,amount_paise,created_at')
      .gt('amount_paise', 0);
    if (scope) q = q.eq('shop_id', scope.id);
    if (review) q = q.eq('status', 'submitted');
    return q
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(PER_KIND + 1);
  }
  const [jobs, subs, plan, b] = await Promise.all([
    orders(),
    subscriptions(),
    db.from('subscription_plan').select('payee_name,upi_id').eq('id', true).single(),
    brand(db),
  ]);
  if (jobs.error || subs.error || plan.error || !plan.data || !jobs.data || !subs.data) return unavailable();
  const full = [...jobs.data, ...subs.data];
  if (scope && full.some((row) => row.shop_id !== scope.id)) return denied();
  const ids = [...new Set(full.map((row) => row.shop_id as string))];
  const names = new Map<string, string>();
  if (!scope && ids.length) {
    const { data, error } = await db.from('shops').select('id,name').in('id', ids);
    if (error || !data) return unavailable();
    for (const row of data) names.set(row.id, row.name);
  }
  const payments: PgPayment[] = [];
  for (const row of [...jobs.data.slice(0, PER_KIND), ...subs.data.slice(0, PER_KIND)]) {
    const job = 'payment_status' in row;
    const kind = job ? 'order' : 'subscription';
    const amount = job ? row.total_paise : row.amount_paise;
    if (
      !Number.isSafeInteger(amount) ||
      amount > Number.MAX_SAFE_INTEGER / (2 * PER_KIND) ||
      amount <= 0 ||
      !Number.isFinite(Date.parse(row.created_at)) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id)
    )
      return unavailable();
    const state = job ? row.payment_status : row.status;
    const status: PgPayment['status'] =
      state === (job ? 'confirmed' : 'approved')
        ? 'Confirmed'
        : state === 'rejected'
          ? 'Declined'
          : job && row.status !== 'draft'
            ? 'Closed'
            : state === 'submitted'
              ? 'In review'
              : state === (job ? 'pending' : 'initiated')
                ? 'Open'
                : 'Closed';
    payments.push({
      kind,
      amount,
      status,
      created: row.created_at,
      shortRef: (job ? 'PL-' : 'SUB-') + row.id.slice(0, 8).toUpperCase(),
      shop: shop?.name ?? names.get(row.shop_id) ?? 'Shop',
      term: job ? null : termLabel(row.term as SubscriptionTerm),
      orderPath: job && shop?.active ? `/shop/orders/${row.id}` : null,
    });
  }
  payments.sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  const result: PgSnapshot = {
    portal,
    viewer,
    shop,
    platform: { name: plan.data.payee_name, upi: plan.data.upi_id },
    brand: b.name,
    editVersion: portal === 'admin' ? b.version : null,
    review,
    asOf: new Date().toISOString(),
    payments,
    limited: jobs.data.length > PER_KIND || subs.data.length > PER_KIND,
  };
  return reply(result);
}

export async function snapshot(req: Request, area: 'shop' | 'admin') {
  if (!trusted(req)) return closed();
  const query = new URL(req.url).search;
  if (query && query !== '?review=1') return reply({ error: 'Invalid filter.' }, 422);
  const review = query === '?review=1';
  try {
    if (area === 'shop') {
      const staff = await getStaffContext({ allowExpired: true });
      if (!staff) return sessionRequired();
      if (staff.membershipError || staff.subscriptionError) return unavailable();
      // Match the existing billing layout's selected membership. Never choose a
      // different (possibly active) shop to bypass expired or staff restrictions.
      const id = staff.allShopIds[0];
      if (
        !id ||
        staff.isAdmin ||
        !staff.profile ||
        staff.profile.id !== staff.user.id ||
        !staff.shopIds.includes(id)
      )
        return denied();
      const term = staff.subscriptions.find((t) => t.shop_id === id);
      const state = subscriptionState(term);
      return await loadLedger(
        staff.admin,
        'shop',
        staff.user.id,
        staff.profile.full_name || 'Shop owner',
        review,
        {
          id,
          active: state.active && staff.activeShopIds.includes(id),
          access: term?.is_permanent ? 'Permanent' : termLabel(term?.term),
          expiry:
            term?.is_permanent || !term?.expires_at || !Number.isFinite(Date.parse(term.expires_at))
              ? null
              : term.expires_at,
        },
      );
    }
    const session = await getSessionProfile();
    if (!session) return sessionRequired();
    if (!session.profile || session.profile.id !== session.user.id) return denied();
    const full = session.profile.role === 'admin';
    if (!full && !(await delegated(session))) return denied();
    return await loadLedger(
      createAdminSupabase(),
      full ? 'admin' : 'billing',
      session.user.id,
      session.profile.full_name || (full ? 'Super admin' : 'Subscription admin'),
      review,
    );
  } catch {
    return unavailable();
  }
}
