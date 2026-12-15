// @vitest-environment jsdom
import React, { type ReactNode } from 'react';
import { expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, render, waitFor } from '@testing-library/react';
import {
  dashboardUrl,
  PG_HOME,
  PRACTICE_URL,
  type PgPayment,
  type PgSnapshot,
  type Portal,
} from '@/lib/printly-pay/shared';
import { PgLink, PgView } from './Access';
import Dashboard from './Dashboard';
const nav = vi.hoisted(() => ({ path: '/shop/subscription', params: 'pg=1' }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.params),
}));
vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    'aria-current': current,
  }: {
    href: string;
    children: ReactNode;
    'aria-current'?: 'page';
  }) => (
    <a href={href} aria-current={current}>
      {children}
    </a>
  ),
}));
const job = '/shop/orders/6f244533-43a2-425b-a6c4-443454354932';
const order: PgPayment = {
  kind: 'order',
  shop: 'Example Print',
  shortRef: 'PL-6F244533',
  term: null,
  amount: 5905,
  created: '2026-05-10T22:00:00Z',
  orderPath: job,
  status: 'In review',
};
const subscription: PgPayment = {
  ...order,
  kind: 'subscription',
  amount: 19900,
  term: 'Monthly',
  shortRef: 'SUB-01011144',
  orderPath: null,
  status: 'Confirmed',
};
const data = (portal: Portal, review = false, active = true): PgSnapshot => ({
  portal,
  viewer: 'Example Person',
  review,
  limited: false,
  brand: 'Studio Pay',
  editVersion: portal === 'admin' ? 0 : null,
  asOf: '2026-05-11T07:00:00Z',
  shop:
    portal === 'shop'
      ? {
          name: 'Example Print',
          upi: active ? 'test@demo' : null,
          active,
          access: 'Monthly',
          expiry: '2026-05-31T12:00:00Z',
        }
      : null,
  platform: { name: 'Plans', upi: 'platform@demo' },
  payments: [
    ...(portal !== 'billing' && active ? [{ ...order, orderPath: portal === 'shop' ? job : null }] : []),
    ...(!review ? [subscription] : []),
  ],
});
const request = vi.fn();
const button = (name: string) => screen.getByRole('button', { name });
const target = (name: string | RegExp) => screen.getByRole('link', { name }).getAttribute('href');
const start = async (portal: Portal = 'shop') => {
  render(<Dashboard portal={portal} />);
  await screen.findByText('Recent payments');
};
beforeEach(() => {
  nav.path = PG_HOME.shop;
  nav.params = 'pg=1';
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_PAY_DASHBOARD', '1');
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '0');
  vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'production');
  request
    .mockReset()
    .mockImplementation(async (url: string) => Response.json(data('shop', url.endsWith('?review=1'))));
  vi.stubGlobal('fetch', request);
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false;
    },
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('preserves normal plan screens when disabled, in isolation or without the PG query', () => {
  const body = (
    <>
      <PgLink portal="shop" />
      <PgView>
        <p>Original subscription</p>
      </PgView>
    </>
  );
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_PAY_DASHBOARD', '0');
  const view = render(body);
  expect(screen.getByText('Original subscription')).toBeTruthy();
  expect(screen.queryByText('PG Dashboard')).toBeNull();
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_PAY_DASHBOARD', '1');
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '1');
  view.rerender(<div>{body}</div>);
  expect(screen.queryByText('PG Dashboard')).toBeNull();
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '0');
  nav.params = '';
  view.rerender(body);
  expect(target('PG Dashboard')).toBe('/shop/subscription?pg=1');
  expect(screen.getByText('Original subscription')).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});
it.each(['shop', 'admin', 'billing'] as Portal[])(
  'mounts the %s dashboard instead of a second copy of the billing workspace',
  async (portal) => {
    nav.path = PG_HOME[portal];
    request.mockResolvedValue(Response.json(data(portal)));
    const spy = vi.fn();
    function Fallback() {
      spy();
      return null;
    }
    render(
      <>
        <PgLink portal={portal} />
        <PgView>
          <Fallback />
        </PgView>
      </>,
    );
    await screen.findByText('Recent payments');
    expect(target('PG Dashboard')).toBe(dashboardUrl(portal));
    expect(request).toHaveBeenCalledWith(
      portal === 'shop' ? '/api/shop/pg' : '/api/admin/pg',
      expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' }),
    );
    expect(spy).not.toHaveBeenCalled();
    const external = screen.getByRole('link', { name: /Practice dashboard/ });
    expect(external.getAttribute('href')).toBe(PRACTICE_URL);
    expect(external.getAttribute('rel')).toContain('noreferrer');
    expect(target(portal === 'shop' ? 'My subscription' : 'Manage subscriptions')).toBe(PG_HOME[portal]);
  },
);
it('links an owner to the original order and settings and keeps review and approved amounts separate', async () => {
  await start();
  expect(target(/PL-6F244533/)).toBe(job);
  expect(target(/Shop settings/)).toBe('/shop/settings');
  expect(screen.getByText('test@demo')).toBeTruthy();
  expect(screen.getByText('platform@demo')).toBeTruthy();
  expect(screen.getByText(/Orders ₹59.05 · Subscriptions ₹0/)).toBeTruthy();
  expect(screen.queryByText('Brand settings')).toBeNull();
  fireEvent.change(screen.getByLabelText('Payment type'), { target: { value: 'order' } });
  expect(screen.queryByText('Monthly plan')).toBeNull();
  fireEvent.change(screen.getByLabelText('Search visible payments'), { target: { value: 'No such order' } });
  expect(screen.getByText(/No matches/)).toBeTruthy();
  fireEvent.click(button('In review'));
  await screen.findByText('Submitted reports');
  expect(request).toHaveBeenLastCalledWith('/api/shop/pg?review=1', expect.anything());
  expect(screen.getByText('PL-6F244533')).toBeTruthy();
});
it('exposes no order navigation, UPI edit shortcut or brand controls to a restricted owner', async () => {
  request.mockResolvedValue(Response.json(data('shop', false, false)));
  await start();
  expect(target('Open recovery')).toBe('/shop/recovery');
  expect(screen.queryByText('Order receiver')).toBeNull();
  expect(screen.queryByText('test@demo')).toBeNull();
  expect(screen.queryByLabelText('Payment type')).toBeNull();
});
it('does not offer the admin console, receiver editing, branding or order links to a subscription-only delegate', async () => {
  request.mockResolvedValue(Response.json(data('billing')));
  await start('billing');
  expect(target(/Pricing, UPI/)).toBe('/admin/billing');
  for (const s of ['Brand settings', 'Shops & KYC', 'Order receiver', 'PL-6F244533'])
    expect(screen.queryByText(s)).toBeNull();
});
it('shows extra pages of records and resets search on refresh', async () => {
  const d = data('admin');
  d.payments = Array.from({ length: 10 }, (_, i) => ({ ...subscription, shortRef: `SUB-${i}` }));
  request.mockImplementation(async () => Response.json(d));
  await start('admin');
  expect(screen.queryByText('SUB-9')).toBeNull();
  fireEvent.click(button('Next payments'));
  expect(screen.getByText('SUB-9')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Search visible payments'), { target: { value: 'sub-4' } });
  expect(screen.getByText('SUB-4')).toBeTruthy();
  fireEvent.click(button('Refresh payments'));
  await screen.findByText('SUB-0');
});
it('only sends label and version, blocks a stale save and preserves the actual receiver', async () => {
  request
    .mockResolvedValueOnce(Response.json(data('admin')))
    .mockResolvedValueOnce(Response.json({}, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ name: 'River Pay', version: 1 }));
  await start('admin');
  fireEvent.click(button('Brand settings'));
  const field = screen.getByLabelText('Display name');
  fireEvent.change(field, { target: { value: 'unsafe@demo' } });
  expect((button('Save name') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(field, { target: { value: '  River    Pay ' } });
  fireEvent.click(button('Save name'));
  await screen.findByText(/changed elsewhere/);
  expect(screen.getByText('Studio Pay')).toBeTruthy();
  fireEvent.click(button('Save name'));
  await screen.findByText(/Display name saved/);
  expect(screen.getByText('platform@demo')).toBeTruthy();
  expect(request).toHaveBeenLastCalledWith(
    '/api/admin/pg',
    expect.objectContaining({ method: 'PUT', body: JSON.stringify({ name: 'River Pay', version: 0 }) }),
  );
  expect(document.title).toContain('River Pay');
});
it('discards hidden-tab data and rechecks the session before redisplay', async () => {
  await start();
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  fireEvent(document, new Event('visibilitychange'));
  expect(screen.queryByText('test@demo')).toBeNull();
  request.mockResolvedValueOnce(Response.json({}, { status: 401 }));
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  fireEvent(document, new Event('visibilitychange'));
  await screen.findByText(/session ended/);
  expect(screen.queryByText('PL-6F244533')).toBeNull();
  fireEvent.click(button('Retry'));
  await waitFor(() => expect(screen.getByText('Recent payments')).toBeTruthy());
});
it('does not show a response for a different portal', async () => {
  request.mockResolvedValueOnce(Response.json(data('admin')));
  render(<Dashboard portal="billing" />);
  await screen.findByText(/could not refresh/);
  expect(screen.queryByText('Studio Pay')).toBeNull();
  expect(screen.queryByText('PL-6F244533')).toBeNull();
});
