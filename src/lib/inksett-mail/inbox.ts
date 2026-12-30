import 'server-only';
import { norm, referenceOK } from '@/lib/inksett-device.mjs';
import type { createAdminSupabase } from '@/lib/supabase';
export type Admin = ReturnType<typeof createAdminSupabase>;
export type InboxItem = {
  id: string;
  number: string;
  amount: number;
  upi: string;
  reference: string;
  reviewOnly?: boolean;
  created: number;
  reported: number;
  reviewPath: string;
};
function referenceFields(input: unknown) {
  const value = norm(input);
  if (input && !referenceOK(value)) return { reference: '', reviewOnly: true };
  return { reference: value };
}
// Both phone and web use the same frozen payee and pending UPI report. No customer details or file contents.
export async function readInbox(admin: Admin, shopId: string | null): Promise<InboxItem[]> {
  if (!shopId) {
    const reports = await admin
      .from('subscription_purchases')
      .select('id,amount_paise,upi_id,utr,created_at,submitted_at')
      .eq('status', 'submitted')
      .gt('amount_paise', 0)
      .order('submitted_at', { ascending: false })
      .limit(81);
    if (reports.error) throw Error('queue');
    return reports.data.map((r) => ({
      id: r.id,
      number: r.id.slice(0, 8).toUpperCase(),
      amount: r.amount_paise,
      upi: r.upi_id,
      ...referenceFields(r.utr),
      created: Date.parse(r.created_at),
      reported: Date.parse(r.submitted_at),
      reviewPath: `/admin/subscriptions#inksett-${r.id}`,
    }));
  }
  const orders = await admin
    .from('orders')
    .select('id,total_paise,utr,created_at,updated_at')
    .eq('shop_id', shopId)
    .eq('payment_method', 'upi')
    .eq('payment_status', 'submitted')
    .eq('status', 'draft')
    .order('updated_at', { ascending: false })
    .limit(81);
  if (orders.error) throw Error('queue');
  if (!orders.data.length) return [];
  const payments = await admin
    .from('payments')
    .select('order_id,raw,amount_paise,utr')
    .eq('status', 'submitted')
    .eq('provider', 'upi')
    .in(
      'order_id',
      orders.data.map((o) => o.id),
    );
  if (payments.error) throw Error('queue');
  const locked = new Map(payments.data.map((p) => [p.order_id, p]));
  return orders.data.flatMap((o) => {
    const payment = locked.get(o.id);
    const upi = payment?.raw?.checkout_upi_id;
    if (typeof upi !== 'string' || !upi || payment?.amount_paise !== o.total_paise || payment?.utr !== o.utr)
      return [];
    return [
      {
        id: o.id,
        number: o.id.slice(0, 8).toUpperCase(),
        amount: o.total_paise,
        upi,
        ...referenceFields(o.utr),
        created: Date.parse(o.created_at),
        reported: Date.parse(o.updated_at),
        reviewPath: '/shop/recovery/' + o.id,
      },
    ];
  });
}
