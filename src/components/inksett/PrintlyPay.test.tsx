// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { buildUpiIntent } from '@/lib/upi';
import type { SubscriptionPurchase } from '@/lib/subscription';
import QRCode from 'qrcode';

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async () => 'data:image/png;base64,AA==') } }));
const id = '11111111-1111-4111-8111-111111111111';
const shop = '22222222-2222-4222-8222-222222222222';
const upi = {
  ...buildUpiIntent({
    upiId: 'test@dummy',
    payeeName: 'Example Shop',
    amountPaise: 1205,
    note: 'Existing note',
  }),
  total_paise: 1205,
  shop_name: 'Example Shop',
};
const purchase: SubscriptionPurchase = {
  id,
  shop_id: shop,
  term: 'monthly',
  upi_id: 'platform@dummy',
  payee_name: 'Example Platform',
  amount_paise: 3775,
  base_amount_paise: 5000,
  discount_paise: 1225,
  promo_code: 'ABC',
  status: 'initiated',
  created_at: new Date().toISOString(),
  utr: null,
  submitted_at: null,
  review_note: '',
  reviewed_at: null,
  period_start: null,
  period_end: null,
};
const view = () => import('./PrintlyPay');
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_INKSETT_CHECKOUT', '1');
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '0');
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it('gives the QR and system handoff the same shop, amount and reference; a return alone cannot confirm', async () => {
  let status = 'pending';
  const posts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        posts.push({ url, body: JSON.parse(String(init.body)) });
        status = 'submitted';
        return Response.json({ ok: true });
      }
      return Response.json({
        track: {
          order_id: id,
          total_paise: 1205,
          payment_status: status,
          status: status === 'confirmed' ? 'queued' : 'draft',
          payment_method: 'upi',
        },
      });
    }),
  );
  const { PrintlyPay } = await view();
  const track = vi.fn();
  render(<PrintlyPay id={id} kind="order" upi={upi} recovered={false} track={track} />);
  const link = await screen.findByRole('link', { name: /Pay with a UPI app/ });
  const url = new URL(link.getAttribute('href')!);
  expect(url.protocol).toBe('upi:');
  expect(url.searchParams.get('pa')).toBe('test@dummy');
  expect(url.searchParams.get('am')).toBe('12.05');
  expect(url.searchParams.get('tr')).toBe('IKP' + id.replaceAll('-', ''));
  expect(url.searchParams.get('tn')).toBe('Existing note');
  await waitFor(() =>
    expect(QRCode.toDataURL).toHaveBeenCalledWith(url.toString(), expect.objectContaining({ margin: 4 })),
  );
  link.addEventListener('click', (e) => e.preventDefault());
  fireEvent.click(link);
  await screen.findByText('Checking payment');
  fireEvent.focus(window);
  expect(posts).toHaveLength(0);
  expect(screen.queryByText('Payment confirmed')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Notify shop/ }));
  await screen.findByText('Processing payment');
  expect(posts).toEqual([{ url: `/api/orders/${id}/payment-submitted`, body: {} }]);
  expect(screen.queryByRole('link')).toBeNull();
  status = 'confirmed';
  fireEvent.focus(window);
  await screen.findByText('Payment confirmed');
  fireEvent.click(screen.getByText('Track order'));
  expect(track).toHaveBeenCalledOnce();
});
it('uses the separate subscription payee and net promo amount; posts the reference to the correct shop purchase', async () => {
  const posts: unknown[] = [];
  let state = 'initiated';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        posts.push({ url, body: JSON.parse(String(init.body)) });
        state = 'submitted';
        return Response.json({ ok: true });
      }
      return Response.json({ purchases: [{ ...purchase, status: state }] });
    }),
  );
  const { PrintlyPay } = await view();
  render(
    <PrintlyPay purchase={purchase} kind="subscription" shopCode="TEST" done={vi.fn()} cancel={vi.fn()} />,
  );
  const link = await screen.findByRole('link', { name: /Pay with a UPI app/ });
  const q = new URL(link.getAttribute('href')!).searchParams;
  expect(q.get('pa')).toBe('platform@dummy');
  expect(q.get('am')).toBe('37.75');
  expect(q.get('tr')).toMatch(/^IKS/);
  fireEvent.click(screen.getByText('Check status'));
  const input = screen.getByLabelText('UPI transaction reference');
  expect(input.hasAttribute('required')).toBe(true);
  fireEvent.change(input, { target: { value: '998877665544' } });
  fireEvent.click(screen.getByRole('button', { name: /Notify Printly/ }));
  await screen.findByText('Processing payment');
  expect(posts).toEqual([
    {
      url: `/api/shop/subscription?shop_id=${shop}`,
      body: { action: 'submit', purchase_id: id, utr: '998877665544' },
    },
  ]);
  state = 'approved';
  fireEvent.focus(window);
  await screen.findByText('Subscription approved');
});
it('does not produce a real link or QR in Printly isolated mode even if both feature flags were enabled', async () => {
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '1');
  vi.stubEnv('NEXT_PUBLIC_INKSETT_DESK', '1');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const { PrintlyPay, inksettEnabled } = await view();
  const { LinkDesk } = await import('./LinkDesk');
  expect(inksettEnabled).toBe(false);
  render(
    <>
      <PrintlyPay id={id} kind="order" upi={upi} recovered={false} track={vi.fn()} />
      <LinkDesk shopId={shop} />
    </>,
  );
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  expect(QRCode.toDataURL).not.toHaveBeenCalled();
});
it.each(['&pa=other%40dummy', '&pn=Other', 'name'])(
  'refuses an inconsistent UPI link instead of presenting an unrelated QR: %s',
  async (variant) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          track: {
            order_id: id,
            total_paise: 1205,
            payment_method: 'upi',
            payment_status: 'pending',
            status: 'draft',
          },
        }),
      ),
    );
    const { PrintlyPay } = await view();
    render(
      <PrintlyPay
        kind="order"
        id={id}
        upi={
          variant === 'name'
            ? { ...upi, shop_name: 'Another recipient' }
            : { ...upi, link: upi.link + variant }
        }
        recovered={false}
        track={vi.fn()}
      />,
    );
    await screen.findByRole('alert');
    expect(screen.queryByRole('link')).toBeNull();
    expect(QRCode.toDataURL).not.toHaveBeenCalled();
  },
);
it('separates the shared checkout label from the locked shop name, UPI ID, amount and QR', async () => {
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_PAY_DASHBOARD', '1');
  vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'production');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json(
        url === '/api/printly-pay/brand'
          ? { name: 'River Pay' }
          : {
              track: {
                order_id: id,
                payment_method: 'upi',
                total_paise: 1205,
                status: 'draft',
                payment_status: 'pending',
              },
            },
      ),
    ),
  );
  const { PrintlyPay } = await view();
  render(<PrintlyPay id={id} kind="order" upi={upi} recovered={false} track={() => {}} />);
  await screen.findByText('River Pay');
  expect(screen.getByText('Example Shop')).toBeTruthy();
  expect(screen.getByText('test@dummy')).toBeTruthy();
  const url = new URL(screen.getByRole('link', { name: /Pay with a UPI app/ }).getAttribute('href')!);
  expect(url.searchParams.get('pn')).toBe('Example Shop');
  expect(url.searchParams.get('pa')).toBe('test@dummy');
  expect(url.searchParams.get('am')).toBe('12.05');
  expect(fetch).toHaveBeenCalledWith(
    '/api/printly-pay/brand',
    expect.objectContaining({ credentials: 'omit' }),
  );
  await waitFor(() => expect(QRCode.toDataURL).toHaveBeenCalledWith(url.toString(), expect.any(Object)));
});
