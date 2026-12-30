import 'server-only';
import { getStaffContext } from '@/lib/api';
import { ISOLATED_TEST_PROJECT, ISOLATED_TEST_SITE } from '@/lib/isolated-test-environment.mjs';
import { makeMailbox } from './gmail.mjs';
import type { Admin, InboxItem } from './inbox';
import { z } from 'zod';
export type Scope = { id: string; actor: string; shopId: string | null; upi: string };
type Packed = { version: string; sealed: string; mailbox_tag: string | null };
const site = () => String(process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '');
export function mailEnabled(req: Request) {
  if (
    process.env.INKSETT_GMAIL_ENABLED !== '1' ||
    process.env.PRINTLY_ISOLATED_TEST === '1' ||
    process.env.NEXT_PUBLIC_PRINTLY_ISOLATED_TEST === '1' ||
    process.env.VERCEL_PROJECT_ID === ISOLATED_TEST_PROJECT ||
    site() === ISOLATED_TEST_SITE
  )
    return false;
  try {
    const expected = new URL(site());
    const host = req.headers.get('host') || new URL(req.url).host;
    return (
      expected.origin === site() &&
      host.toLowerCase() === expected.host &&
      (expected.protocol === 'https:' ||
        (expected.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(expected.hostname)))
    );
  } catch {
    return false;
  }
}
export function sameSite(req: Request) {
  return (
    req.headers.get('origin') === site() &&
    /^(same-origin|none)$/.test(req.headers.get('sec-fetch-site') || 'same-origin')
  );
}
export const accountFor = (actor: string, shopId: string | null) =>
  shopId ? 'shop:' + shopId : 'admin:' + actor;
export async function receivingScope(
  admin: Admin,
  actor: string,
  shopId: string | null,
): Promise<Scope | null> {
  const source = shopId
    ? await admin
        .from('shops')
        .select('upi_id')
        .eq('id', shopId)
        .eq('owner_id', actor)
        .eq('status', 'active')
        .maybeSingle()
    : await admin.from('subscription_plan').select('upi_id').eq('id', true).maybeSingle();
  if (source.error || !source.data) return null;
  return { id: accountFor(actor, shopId), actor, upi: String(source.data.upi_id || '').trim(), shopId };
}
// Require the same signed-in owner at start AND callback. The account in the proof is encrypted and single-use.
export async function mailOwner(shopId: string | null, expected?: string) {
  const staff = await getStaffContext({ allowExpired: true });
  if (!staff?.profile || staff.membershipError) return null;
  if ((shopId && (staff.isAdmin || !staff.allShopIds.includes(shopId))) || (!shopId && !staff.isAdmin))
    return null;
  const { admin, user } = staff;
  if (expected && accountFor(user.id, shopId) !== expected) return null;
  const scope = await receivingScope(admin, user.id, shopId);
  return scope ? { scope, admin } : null;
}
export function shopFromProof(account: string) {
  if (!/^(shop|admin):/.test(account) || !z.string().uuid().safeParse(account.split(':')[1]).success)
    throw Error('invalid account');
  return account.startsWith('shop:') ? account.slice(5) : null;
}
function vault(admin: Admin) {
  return {
    async get(scope: Scope) {
      const res = await admin
        .from('inksett_mail')
        .select('version,sealed')
        .eq('account', scope.id)
        .eq('actor_id', scope.actor)
        .maybeSingle();
      if (res.error) throw Error('mail vault');
      return res.data;
    },
    async put(scope: Scope, old: string | null, value: Packed) {
      const table = admin.from('inksett_mail');
      const query = old
        ? table.update(value).eq('account', scope.id).eq('actor_id', scope.actor).eq('version', old)
        : table.insert({ ...value, account: scope.id, actor_id: scope.actor, shop_id: scope.shopId });
      const res = await query.select('version').maybeSingle();
      if (res.error && res.error.code !== '23505') throw Error('mail vault');
      return !res.error && res.data?.version === value.version;
    },
    async remove(scope: Scope, old: string) {
      const res = await admin
        .from('inksett_mail')
        .delete()
        .eq('account', scope.id)
        .eq('actor_id', scope.actor)
        .eq('version', old)
        .select('version')
        .maybeSingle();
      if (res.error) throw Error('mail vault');
      return res.data?.version === old;
    },
    async conflicts(scope: Scope, rows: InboxItem[]) {
      const res = await admin.rpc('inksett_mail_conflicts', {
        p_shop: scope.shopId,
        p_reports: rows.map((r) => ({ id: r.id, ref: r.reference })),
      });
      if (res.error || !Array.isArray(res.data)) throw Error('mail check unavailable');
      return res.data;
    },
  };
}
export function mailbox(admin?: Admin) {
  // Without a user session this instance may only decode and check the callback proof, never read a vault.
  return makeMailbox({ origin: site(), store: admin ? vault(admin) : null, env: process.env });
}
