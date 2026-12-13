import 'server-only';
import { getSessionProfile } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';
import {
  ISOLATED_TEST_PROJECT,
  ISOLATED_TEST_SITE,
  ISOLATED_TEST_SUPABASE,
} from '@/lib/isolated-test-environment.mjs';

// A delegate is NOT a profiles.role=admin. No other admin, shop, phone or mailbox endpoint uses this helper.
const site = () => String(process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '');
export function billingEnabled() {
  if (
    process.env.INKSETT_BILLING_ENABLED !== '1' ||
    process.env.NEXT_PUBLIC_INKSETT_BILLING !== '1' ||
    process.env.PRINTLY_ISOLATED_TEST === '1' ||
    process.env.NEXT_PUBLIC_PRINTLY_ISOLATED_TEST === '1' ||
    process.env.VERCEL_PROJECT_ID === ISOLATED_TEST_PROJECT ||
    site() === ISOLATED_TEST_SITE ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') === ISOLATED_TEST_SUPABASE
  )
    return false;
  try {
    const u = new URL(site());
    return (
      u.origin === site() &&
      (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)))
    );
  } catch {
    return false;
  }
}
export function billingOrigin(req: Request) {
  const u = new URL(req.url);
  return (
    billingEnabled() &&
    (req.headers.get('host') || u.host).toLowerCase() === new URL(site()).host &&
    ['same-origin', 'none'].includes(req.headers.get('sec-fetch-site') || 'same-origin') &&
    (req.method === 'GET'
      ? !req.headers.has('origin') || req.headers.get('origin') === site()
      : req.headers.get('origin') === site() &&
        /^application\/json\b/i.test(req.headers.get('content-type') || ''))
  );
}
export async function delegated(session: Awaited<ReturnType<typeof getSessionProfile>>) {
  if (!billingEnabled() || !session?.user.email_confirmed_at || session.profile?.role !== 'customer')
    return false;
  try {
    const { data, error } = await createAdminSupabase().rpc('inksett_can_bill', { p_user: session.user.id });
    return !error && data === true;
  } catch {
    return false;
  }
}
export async function billingSession(req: Request) {
  const session = await getSessionProfile();
  if (!session) return null;
  const full = session.profile?.role === 'admin';
  if (!billingEnabled()) return full ? { user: session.user, limited: false, strict: false } : null;
  if (!billingOrigin(req) || (!full && !(await delegated(session)))) return null;
  return { user: session.user, limited: !full, strict: true };
}
