'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { clearCustomerOrders, recentOrders, type RecentOrder } from '@/lib/customer-order-history';

export default function MyOrders() {
  const [orders, setOrders] = useState<RecentOrder[] | null>(null);
  const [reference, setReference] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => { setOrders(recentOrders()); }, []);
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reference.trim());
  return <main className="mx-auto min-h-screen max-w-xl space-y-5 px-5 py-10">
    <Link href="/" className="text-sm font-bold text-orange-700">← Printly home</Link>
    <h1 className="text-3xl font-extrabold">My orders</h1>
    <p className="text-sm text-neutral-600">Recent order links saved in this browser for up to 30 days. This list does not prove payment. If you already paid, do not pay again—open tracking or contact the shop.</p>
    {orders === null ? <p>Loading saved orders…</p> : orders.length ? <ul className="space-y-3">
      {orders.map(o => <li key={o.order_id} className="rounded-2xl border bg-white p-4">
        <p className="mb-2 text-xs text-neutral-500">Saved {new Date(o.saved_at).toLocaleString()}</p>
        <Link href={`/track/${o.order_id}`} className="block break-all font-mono text-sm font-bold text-orange-700">{o.order_id} →</Link>
      </li>)}
    </ul> : <p className="rounded-xl bg-orange-50 p-4 text-sm">No saved orders in this browser.</p>}
    <form onSubmit={e => { if (!valid) { e.preventDefault(); setError(true); } }} action={valid ? `/track/${reference.trim()}` : undefined} className="space-y-2">
      <label htmlFor="order-reference" className="block text-sm font-bold">Have an order reference?</label>
      <input id="order-reference" value={reference} onChange={e => { setReference(e.target.value); setError(false); }} className="input w-full" placeholder="Paste the full order ID" autoComplete="off" />
      {error && <p role="alert" className="text-sm text-red-700">Enter the full order ID from your tracking link.</p>}
      <button className="btn btn-primary min-h-11 px-5">Open tracking</button>
    </form>
    <p className="text-xs text-neutral-500">Private browsing, clearing browser data or switching devices can remove this history. Keep your tracking link private. If your payment is missing from tracking, contact the shop with your UPI transaction reference; it still needs confirmation.</p>
    {!!orders?.length && <button className="min-h-11 text-sm text-neutral-600 underline" onClick={() => {
      if (window.confirm('Remove saved links from this browser? Orders and payments will not be deleted.')) { clearCustomerOrders(); setOrders([]); }
    }}>Clear saved links on this device</button>}
  </main>;
}
