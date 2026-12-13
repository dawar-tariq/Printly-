// The query selects a view, never an identity or a permission. The public launcher uses
// existing Printly routes so the same links work even before this module is enabled.
export const PG_HOME = {
  shop: '/shop/subscription',
  admin: '/admin/subscriptions',
  billing: '/admin/billing',
} as const;
export type Portal = keyof typeof PG_HOME;
export const dashboardUrl = (portal: Portal) => `${PG_HOME[portal]}?pg=1`;
export const PRACTICE_URL = 'https://printly-pay.vercel.app/';
export const DEFAULT_BRAND = 'Printly Pay';
export const pgUiOn = () =>
  process.env.NEXT_PUBLIC_PRINTLY_PAY_DASHBOARD === '1' &&
  process.env.NEXT_PUBLIC_PRINTLY_ISOLATED_TEST !== '1' &&
  process.env.NEXT_PUBLIC_VERCEL_ENV !== 'preview';

export function wantsBillingDashboard(next: unknown) {
  return pgUiOn() && (next === dashboardUrl('admin') || next === dashboardUrl('billing'));
}

// Plain text only. Preserve multilingual names. Don't accept VPAs, links, angle
// brackets or invisible directional overrides that could disguise a payee.
export function cleanName(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 72) return null;
  const v = input.normalize('NFC').trim().replace(/\s+/gu, ' ');
  if (
    !v ||
    v.length > 36 ||
    !/[\p{L}\p{N}]/u.test(v) ||
    /[<>@:/\\\p{Cc}\p{Cs}\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(input) ||
    /(?:^|\s)(?:www\.|[a-z\d-]+\.[a-z]{2,}\b)/i.test(v)
  )
    return null;
  return v;
}
export type PgPayment = {
  kind: 'order' | 'subscription';
  shortRef: string;
  shop: string;
  term: string | null;
  amount: number;
  created: string;
  status: 'Confirmed' | 'In review' | 'Open' | 'Declined' | 'Closed';
  // Only an authorized, active owner gets the normal internal order-detail link.
  orderPath: string | null;
};
export type PgSnapshot = {
  portal: Portal;
  viewer: string;
  asOf: string;
  shop: null | { name: string; upi: string | null; active: boolean; access: string; expiry: string | null };
  platform: { name: string | null; upi: string | null };
  brand: string;
  // Only a full admin with shared branding enabled may edit the name.
  editVersion: number | null;
  payments: PgPayment[];
  limited: boolean;
  review: boolean;
};
export const PER_KIND = 40;
