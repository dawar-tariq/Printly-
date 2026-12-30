'use client';
import { useState, useCallback, useRef, useEffect } from 'react';
import { Checkout, type Bill, type State } from './Checkout';
import { buildUpiIntent, isValidUpiId } from '@/lib/upi';
import { termLabel, type SubscriptionPurchase } from '@/lib/subscription';

// Browser-controlled data is never used to credit an account. Use the existing server-frozen checkout.
export const inksettEnabled =
  process.env.NEXT_PUBLIC_INKSETT_CHECKOUT === '1' && process.env.NEXT_PUBLIC_PRINTLY_ISOLATED_TEST !== '1';
type Target =
  | {
      kind: 'order';
      id: string;
      upi: { shop_name: string; pa: string; link: string; total_paise: number };
      recovered: boolean;
      track: () => void;
    }
  | {
      kind: 'subscription';
      purchase: SubscriptionPurchase;
      shopCode: string;
      done: () => void;
      cancel: () => void;
    };
export function PrintlyPay(props: Target) {
  const sub = props.kind === 'subscription';
  const id = sub ? props.purchase.id : props.id;
  const destination = sub ? props.purchase.upi_id : props.upi.pa;
  const payee = sub ? props.purchase.payee_name : props.upi.shop_name;
  const amount = sub ? props.purchase.amount_paise : props.upi.total_paise;
  const label = id.slice(0, 8).toUpperCase();
  const [state, setState] = useState<State>(
    sub && props.purchase.status === 'submitted' ? 'submitted' : 'open',
  );
  const [offline, setOffline] = useState(false);
  const [timer, setTimer] = useState({ expires: 0, serverTime: 0 });
  const seq = useRef(0);
  const shop = sub ? props.purchase.shop_id : '';
  const url = sub
    ? '/api/shop/subscription?shop_id=' + encodeURIComponent(shop)
    : '/api/orders/' + id + '/track';
  const reported = sub && props.purchase.status === 'submitted';
  useEffect(() => {
    if (reported) setState((s) => (s === 'open' ? 'submitted' : s));
  }, [reported]);
  const check = useCallback(async () => {
    const turn = ++seq.current;
    try {
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      const body = await response.json();
      if (!response.ok) throw Error();
      const row = sub ? body.purchases?.find((p: SubscriptionPurchase) => p.id === id) : body.track;
      if (!row || (!sub && (row.order_id !== id || row.payment_method !== 'upi'))) throw Error();
      if (
        sub
          ? row.shop_id !== shop || row.upi_id !== destination || row.amount_paise !== amount
          : row.total_paise !== amount
      )
        throw Error();
      const next = sub
        ? (
            {
              initiated: 'open',
              submitted: 'submitted',
              approved: 'confirmed',
              cancelled: 'rejected',
              rejected: 'rejected',
            } as Record<string, State>
          )[row.status]
        : row.payment_status !== 'confirmed' && row.status !== 'draft'
          ? 'rejected'
          : (
              {
                pending: 'open',
                submitted: 'submitted',
                confirmed: 'confirmed',
                rejected: 'rejected',
              } as Record<string, State>
            )[row.payment_status];
      if (!next) throw Error();
      if (seq.current === turn) {
        setOffline(false);
        setState((current) =>
          current === 'confirmed' || (current === 'submitted' && next === 'open') ? current : next,
        );
      }
      return next;
    } catch {
      if (seq.current === turn) setOffline(true);
      throw Error('Could not check the payment. Do not pay again if debited.');
    }
  }, [id, sub, url, shop, destination, amount]);
  useEffect(() => {
    const start = Date.now();
    setTimer({ expires: start + 300000, serverTime: start });
    return () => {
      ++seq.current;
    };
  }, [id]);
  useEffect(() => {
    if (!inksettEnabled || state === 'confirmed' || state === 'rejected') return;
    const poll = () => {
      if (document.visibilityState === 'visible') void check().catch(() => {});
    };
    poll();
    const t = window.setInterval(poll, offline ? 18000 : state === 'submitted' ? 6000 : 15000);
    return () => window.clearInterval(t);
  }, [check, offline, state]);
  const unavailable = (
    <p role="alert">Payment details unavailable. Please contact the recipient before paying.</p>
  );
  if (
    !inksettEnabled ||
    !destination ||
    !isValidUpiId(destination) ||
    !payee ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  )
    return unavailable;
  const link = sub
    ? buildUpiIntent({
        upiId: destination,
        payeeName: payee,
        amountPaise: amount,
        note: `Printly ${props.shopCode} ${label}`,
      }).link
    : props.upi.link;
  let intent: URL;
  try {
    intent = new URL(link);
  } catch {
    return unavailable;
  }
  const q = intent.searchParams;
  if (
    !/^upi:\/\/pay\?/i.test(link) ||
    intent.hash ||
    q.getAll('pa').length !== 1 ||
    q.get('pa') !== destination.trim() ||
    !payee.trim() ||
    q.getAll('pn').length !== 1 ||
    q.get('pn') !== payee.trim().slice(0, 50) ||
    q.getAll('am').length !== 1 ||
    q.get('am') !== (amount / 100).toFixed(2) ||
    q.getAll('cu').length !== 1 ||
    q.get('cu') !== 'INR'
  )
    return unavailable;
  intent.searchParams.set('tr', `IK${sub ? 'S' : 'P'}${id.replace(/-/g, '')}`);
  const bill: Bill = {
    token: id,
    number: label,
    title: sub ? `Printly · ${termLabel(props.purchase.term)} plan` : 'Printly · Print order',
    payee,
    upi: destination,
    amount,
    kind: props.kind,
    ...timer,
    state,
    created: 0,
    demo: false,
    intent: intent.toString().replace(/\+/g, '%20'),
  };
  async function report(value: string) {
    const ref = value.trim();
    const plain = ref.replace(/[ -]/g, '');
    if ((sub || ref) && (!/^[a-zA-Z0-9]{8,35}$/.test(plain) || !/[0-9]/.test(plain)))
      throw Error('Check the UPI transaction reference. Never enter a PIN or OTP.');
    const response = await fetch(sub ? url : `/api/orders/${id}/payment-submitted`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(sub ? { action: 'submit', purchase_id: id, utr: ref } : { utr: ref || undefined }),
      signal: AbortSignal.timeout(15000),
    }).catch(() => null);
    if (!response?.ok) {
      const latest = await check();
      if (latest === 'submitted' || latest === 'confirmed') return;
      const error = await response?.json().catch(() => null);
      throw Error(error?.error?.message || 'Could not submit. Check order status before trying again.');
    }
    ++seq.current;
    setState((s) => (s === 'confirmed' ? s : 'submitted'));
    setOffline(false);
  }
  return (
    <Checkout
      embedded
      bill={bill}
      offline={offline}
      recovered={!sub && props.recovered}
      onReport={report}
      onCheck={async () => {
        await check();
      }}
      onRenew={async () => {
        if ((await check()) === 'open') {
          const t = Date.now();
          setTimer({ expires: t + 300000, serverTime: t });
        }
      }}
      onTrack={sub ? undefined : props.track}
      onFinish={sub ? props.done : props.track}
      onCancel={sub ? props.cancel : undefined}
    />
  );
}
