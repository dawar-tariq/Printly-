import { readJsonBody } from '@/lib/request-body';
import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/api';
import { billingSession } from '@/lib/inksett-billing';
import { createAdminSupabase } from '@/lib/supabase';
import { subscriptionMutationError } from '@/lib/subscription-server';

const input = z.object({ purchase_id: z.string().uuid(), action: z.enum(['approve', 'reject']), note: z.string().trim().max(500).default(''), bank_checked: z.literal(true).optional(), bank_reference: z.string().trim().min(6).max(40).optional() });
export async function POST(req: Request) {
  const session = await billingSession(req);
  if (!session) return jsonError(403, 'forbidden', 'Admin only.');
  const parsed = input.safeParse(await readJsonBody(req));
  if (!parsed.success) return jsonError(422, 'validation', 'Invalid review.');
  const admin = createAdminSupabase();
  if (session.strict && parsed.data.action === 'approve') {
    const norm = (s: string) => s.toUpperCase().replace(/[\s-]/g, '');
    const ref = norm(parsed.data.bank_reference || '');
    if (!parsed.data.bank_checked || !/^[A-Z0-9]{6,40}$/.test(ref)) return jsonError(422, 'bank_check', 'Check the bank credit independently and enter its reference.');
    const row = await admin.from('subscription_purchases').select('utr,requested_by,status').eq('id', parsed.data.purchase_id).maybeSingle();
    if (row.error) return jsonError(503, 'db', 'Could not check the payment.');
    if (!row.data || row.data.requested_by === session.user.id || !['submitted', 'approved'].includes(row.data.status) || norm(String(row.data.utr || '')) !== ref) return jsonError(409, 'conflict', 'Check the purchase and bank reference before confirming.');
  }
  const { data, error } = await admin.rpc('review_subscription_purchase', {
    p_purchase_id: parsed.data.purchase_id, p_actor: session.user.id, p_action: parsed.data.action, p_note: parsed.data.note,
  });
  if (error) return subscriptionMutationError(error);
  return jsonOk({ ok: true, purchase: data }, { headers: { 'Cache-Control': 'private, no-store' } });
}
