// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LinkDesk } from './LinkDesk';
const sender = 'credits@bank.example';
const shop = '22222222-2222-4222-8222-222222222222';
const defaults = {
  enabled: true,
  demo: false,
  linked: false,
  connected: false,
  pending: false,
  upi: 'shop@dummy',
  senders: [sender],
  sender: '',
  mailbox: '',
  issue: '',
  checked: 0,
  next: 0,
  eligible: 0,
  hints: {},
};
beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_INKSETT_DESK', '0');
  vi.stubEnv('NEXT_PUBLIC_INKSETT_GMAIL', '1');
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '0');
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it('opens a dedicated opt-in flow on the receiving desk only and never collects a Gmail password', async () => {
  let pending = false;
  const calls: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(url).toBe('/api/inksett/gmail');
    const data = JSON.parse(String(init.body));
    calls.push(data);
    if (data.action === 'connect') {
      pending = true;
      return Response.json({ url: 'https://accounts.google.com/o/oauth2/v2/auth?state=test' });
    }
    return Response.json({ ...defaults, pending });
  });
  render(<LinkDesk shopId={shop} />);
  expect(calls).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: /Gmail alerts/ }));
  const button = (await screen.findByRole('button', { name: 'Connect Gmail' })) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(document.querySelector('input[type=password]')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  const link = await screen.findByRole('link', { name: /Continue to Google/ });
  expect(link.getAttribute('href')).toMatch(/^https:\/\/accounts.google.com\//);
  expect(calls).toContainEqual({ action: 'connect', shopId: shop, sender, last4: '', consent: true });
});
it('shows links to existing admin reviews, never an email approval button; can revoke access', async () => {
  let linked = true;
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    const data = JSON.parse(String(init.body));
    expect(data.shopId).toBe(null);
    if (data.action === 'disconnect') {
      linked = false;
      return Response.json({ ok: true });
    }
    return Response.json(
      linked
        ? {
            ...defaults,
            linked: true,
            connected: true,
            eligible: 1,
            hints: { one: 'matched' },
            pendingRows: [
              { id: 'one', number: 'ABC', amount: 5000, reviewPath: '/admin/subscriptions#inksett-one' },
            ],
          }
        : defaults,
    );
  });
  render(<LinkDesk />);
  fireEvent.click(screen.getByRole('button', { name: /Gmail alerts/ }));
  expect((await screen.findByRole('link', { name: /Gmail match/ })).getAttribute('href')).toBe(
    '/admin/subscriptions#inksett-one',
  );
  expect(screen.queryByRole('button', { name: /approve/i })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect inbox' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, disconnect' }));
  await waitFor(() => expect(linked).toBe(false));
  await screen.findByRole('button', { name: 'Connect Gmail' });
});
it('hides Gmail on the isolated native test site', () => {
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '1');
  render(<LinkDesk shopId={shop} />);
  expect(screen.queryByRole('button', { name: /Gmail/ })).toBeNull();
});

it('drops consent and masked digits before presenting a changed receiver', async () => {
  let upi = 'shop@dummy';
  vi.stubGlobal('fetch', async () => Response.json({ ...defaults, upi }));
  render(<LinkDesk shopId={shop} />);
  fireEvent.click(screen.getByRole('button', { name: /Gmail alerts/ }));
  await screen.findByText(upi);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.change(screen.getByLabelText(/last 4 digits/), { target: { value: '7654' } });
  expect((screen.getByRole('button', { name: 'Connect Gmail' }) as HTMLButtonElement).disabled).toBe(false);
  upi = 'second@dummy';
  fireEvent.focus(window);
  await screen.findByText(upi);
  expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  expect((screen.getByLabelText(/last 4 digits/) as HTMLInputElement).value).toBe('');
  expect((screen.getByRole('button', { name: 'Connect Gmail' }) as HTMLButtonElement).disabled).toBe(true);
});
