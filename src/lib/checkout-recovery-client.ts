import { rememberCustomerOrder } from './customer-order-history';
export type PendingCheckout = { order_id: string; method: 'upi' | 'cod'; quote_token: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const key = (slug: string) => `printly-checkout-v1:${slug}`;

/** Save BEFORE launching payment; no contact details or payment credentials. */
export function rememberCheckout(slug: string, pending: PendingCheckout): boolean {
  rememberCustomerOrder(pending.order_id);
  try {
    window.localStorage.setItem(key(slug), JSON.stringify({ order_id: pending.order_id, method: pending.method, quote_token: pending.quote_token, saved_at: Date.now() }));
    return true;
  } catch { return false; }
}

/** Persist across browser restarts on the same device; never use as payment proof. */
export function rememberedCheckout(slug: string): PendingCheckout | null {
  try {
    const raw = window.localStorage.getItem(key(slug)) ?? window.sessionStorage.getItem(key(slug));
    if (!raw || raw.length > 1000) return null;
    const value = JSON.parse(raw) as Partial<PendingCheckout> & { saved_at?: number };
    if (value.saved_at !== undefined && (typeof value.saved_at !== 'number' || !Number.isFinite(value.saved_at) || value.saved_at > Date.now() || value.saved_at < Date.now() - 30*86400000)) return null;
    if (typeof value.order_id !== 'string' || !UUID.test(value.order_id) ||
        (value.method !== 'upi' && value.method !== 'cod') ||
        typeof value.quote_token !== 'string' || !/^[0-9a-f]{64}$/.test(value.quote_token)) return null;
    return { order_id: value.order_id, method: value.method, quote_token: value.quote_token };
  } catch { return null; }
}

export function forgetCheckout(slug: string) {
  try { window.localStorage.removeItem(key(slug)); window.sessionStorage.removeItem(key(slug)); } catch { /* Storage may be disabled. */ }
}
