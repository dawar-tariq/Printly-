import { z } from 'zod';
import { getSessionProfile, jsonOk, jsonError } from '@/lib/api';
import { billingOrigin, delegated } from '@/lib/inksett-billing';
import { readJsonBody } from '@/lib/request-body';
import { createAdminSupabase } from '@/lib/supabase';
const input = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('grant'),
      target: z.string().uuid(),
      email: z.string().trim().email().max(254),
    })
    .strict(),
  z.object({ action: z.literal('revoke'), target: z.string().uuid() }).strict(),
]);
const noStore = { headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } };
const denied = () => jsonError(403, 'forbidden', 'Billing access is unavailable.');
export async function GET(req: Request) {
  if (!billingOrigin(req)) return denied();
  const session = await getSessionProfile();
  if (!session) return denied();
  if (session.profile?.role !== 'admin')
    return (await delegated(session)) ? jsonOk({ billingOnly: true }, noStore) : denied();
  const db = createAdminSupabase();
  const [grants, activity] = await Promise.all([
    db
      .from('inksett_billing_access')
      .select('user_id,email,changed_at')
      .eq('active', true)
      .order('changed_at', { ascending: false }),
    db
      .from('inksett_billing_audit')
      .select('actor_id,target_id,event,created_at')
      .order('created_at', { ascending: false })
      .limit(12),
  ]);
  if (grants.error || activity.error) return jsonError(503, 'db', 'Could not load billing permissions.');
  return jsonOk({ grants: grants.data ?? [], activity: activity.data ?? [] }, noStore);
}
export async function POST(req: Request) {
  if (!billingOrigin(req)) return denied();
  const session = await getSessionProfile();
  if (!session || session.profile?.role !== 'admin') return denied();
  const parsed = input.safeParse(await readJsonBody(req));
  if (!parsed.success || parsed.data.target === session.user.id)
    return jsonError(422, 'validation', 'Use another verified account’s Auth user ID and email.');
  const task = parsed.data;
  const { data, error } = await createAdminSupabase().rpc('inksett_set_billing', {
    p_actor: session.user.id,
    p_target: task.target,
    p_enabled: task.action === 'grant',
    p_email: task.action === 'grant' ? task.email.toLowerCase() : '',
  });
  if (error?.message?.includes('BILLING_NOT_ELIGIBLE'))
    return jsonError(
      422,
      'ineligible',
      'Check the verified email, user ID and account status. Use a dedicated account without shop or admin privileges.',
    );
  if (error?.message?.includes('BILLING_CHANGED'))
    return jsonError(409, 'stale', 'Access changed. Refresh the team and try again.');
  if (error || data !== true)
    return jsonError(503, 'db', 'Could not verify the permission change. Refresh before trying again.');
  return jsonOk({ ok: true }, noStore);
}
