import { z } from 'zod';
import { getSessionProfile, jsonError, jsonOk } from '@/lib/api';
import { createAdminSupabase } from '@/lib/supabase';
import { SHOP_SIGNUP_POLICY_REVISION } from '@/lib/shop-signup-consent';
import { ISOLATED_TEST_SITE } from '@/lib/isolated-test-environment.mjs';

// QA only. Authentication and explicit acceptance are both required; neither
// the actor nor a referral code is accepted from the browser.
export async function POST(req: Request) {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') return jsonError(404, 'unavailable', 'Affiliate programme is not available.');
  let body: unknown;
  try { body = await req.json(); } catch { return jsonError(422, 'consent_required', 'Please agree to the current terms and privacy policy.'); }
  const consent = z.object({ policy_consent: z.literal(true), policy_revision: z.literal(SHOP_SIGNUP_POLICY_REVISION) }).strict().safeParse(body);
  if (!consent.success) return jsonError(422, 'consent_required', 'Please agree to the current terms and privacy policy.');
  const session = await getSessionProfile();
  if (!session) return jsonError(401, 'sign_in_required', 'Sign in with a verified email to continue.');
  try {
    const { data, error } = await createAdminSupabase().rpc('program_register_affiliate_with_consent', {
      p_actor: session.user.id, p_policy_revision: SHOP_SIGNUP_POLICY_REVISION,
    });
    if (error?.message?.includes('VERIFIED_ACCOUNT_REQUIRED')) return jsonError(403, 'verified_email_required', 'Verify your email before joining.');
    if (!error && data && typeof data.code === 'string' && /^[A-Z0-9]{12,32}$/.test(data.code) && ['active', 'suspended'].includes(data.status)) {
      const url = new URL('/shop/signup', ISOLATED_TEST_SITE);
      url.searchParams.set('referral', data.code);
      return jsonOk({ code: data.code, status: data.status, url: url.toString() }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
  } catch { /* RPC is idempotent; retry after an uncertain response. */ }
  return jsonError(503, 'unavailable', 'Could not register. Please try again.');
}
