import { matchesCapturedTestPayment, verifyRazorpayCheckoutSignature } from './razorpay-test-verification.mjs';

const TEST_PROJECT = 'prj_wP9dOsgFjQjhHGYcAiC5qGA7bQD1';
const TEST_DB = 'https://rahfmpsdbwbktlobntkm.supabase.co';
const TEST_SITE = 'https://printly-native-test.vercel.app';
const base = 'https://api.razorpay.com/v1';

/** Do not allow a live key, production database, or production site. */
export function testRazorpayConfig(env = process.env) {
  if (env.PRINTLY_ISOLATED_TEST !== '1' || env.VERCEL_PROJECT_ID !== TEST_PROJECT || env.NEXT_PUBLIC_SUPABASE_URL !== TEST_DB ||
      env.NEXT_PUBLIC_SITE_URL !== TEST_SITE || !/^rzp_test_[A-Za-z0-9]+$/.test(env.RAZORPAY_TEST_KEY_ID ?? '') ||
      !env.RAZORPAY_TEST_KEY_SECRET || env.RAZORPAY_TEST_KEY_SECRET.length > 256) return null;
  return { keyId: env.RAZORPAY_TEST_KEY_ID, secret: env.RAZORPAY_TEST_KEY_SECRET };
}

async function request(config, path, init, fetcher) {
  const response = await fetcher(`${base}${path}`, { ...init, headers: { authorization: `Basic ${Buffer.from(`${config.keyId}:${config.secret}`).toString('base64')}`, 'content-type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Razorpay request failed');
  return response.json();
}

// On timeout the provider may have created the order; never blindly retry this
// call. The database needs a durable creating/unknown/reconciliation state.
export async function createTestRazorpayOrder(config, purchaseId, amountPaise, fetcher = fetch) {
  if (!config || !/^rzp_test_[A-Za-z0-9]+$/.test(config.keyId) || !config.secret || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(purchaseId) || !Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw new Error('Invalid test order');
  const order = await request(config, '/orders', { method: 'POST', body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt: purchaseId }) }, fetcher);
  if (!/^order_[A-Za-z0-9]+$/.test(order?.id ?? '') || order.amount !== amountPaise || order.currency !== 'INR' || order.receipt !== purchaseId) throw new Error('Could not confirm test order');
  return { id: order.id, amount: order.amount, currency: order.currency };
}

// Use the trusted stored order ID and amount, not values supplied by checkout.
export async function verifyTestRazorpayPayment(config, expected, signature, fetcher = fetch) {
  if (!config || !/^rzp_test_[A-Za-z0-9]+$/.test(config.keyId) || !verifyRazorpayCheckoutSignature(expected?.orderId, expected?.paymentId, signature, config.secret)) return false;
  const payment = await request(config, `/payments/${expected.paymentId}`, { method: 'GET' }, fetcher);
  return matchesCapturedTestPayment(payment, expected);
}

// Recovery uses Razorpay's authenticated order-payments API, never browser input.
export async function findCapturedTestPayment(config, expected, fetcher = fetch) {
  if (!config || !/^rzp_test_[A-Za-z0-9]+$/.test(config.keyId) || !config.secret || !/^order_[A-Za-z0-9]+$/.test(expected?.orderId ?? '') || !Number.isSafeInteger(expected.amountPaise) || expected.amountPaise <= 0) throw new Error('Invalid test order');
  const result = await request(config, `/orders/${expected.orderId}/payments?count=100`, {method:'GET'}, fetcher);
  if (!Array.isArray(result?.items) || result.items.length > 100 || result.count !== result.items.length) throw new Error('Incomplete payment list');
  const matches = result.items.filter(p => /^pay_[A-Za-z0-9]{6,30}$/.test(p?.id ?? '') && matchesCapturedTestPayment(p, {...expected,paymentId:p.id}));
  if (matches.length > 1) throw new Error('Multiple captured payments require review');
  return matches[0]?.id ?? null;
}
