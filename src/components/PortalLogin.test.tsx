// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ search: '', replace: vi.fn(), refresh: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), getSession: vi.fn(), revoke: vi.fn(), profile: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }), useSearchParams: () => new URLSearchParams(mocks.search) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/supabase-client', () => ({ createBrowserSupabase: () => ({
  auth: { signInWithPassword: mocks.signIn, signOut: mocks.signOut, getSession: mocks.getSession, admin: { signOut: mocks.revoke } },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) }),
}) }));
import { PortalLogin } from './PortalLogin';

beforeEach(() => {
  mocks.search = '';
  vi.clearAllMocks();
  mocks.signIn.mockResolvedValue({ data: { user: { id: 'admin-id' } }, error: null });
  mocks.getSession.mockResolvedValue({ data: { session: { access_token: 'session-token' } }, error: null });
  mocks.revoke.mockResolvedValue({ error: null });
  mocks.signOut.mockResolvedValue({ error: null });
  mocks.profile.mockReset();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function submit() {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'admin@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('separate shop and admin sign-in', () => {
  it('takes an administrator directly to the admin console', async () => {
    mocks.profile.mockResolvedValue({ data: { role: 'admin' }, error: null });
    render(<PortalLogin portal="admin" />);
    expect(screen.getByText('Admin sign in')).toBeTruthy();
    expect(screen.queryByText(/Apply to join/)).toBeNull();
    submit();
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/admin'));
  });
  it('routes an admin who used the old shop-login URL to the admin console', async () => {
    mocks.profile.mockResolvedValue({ data: { role: 'admin' }, error: null });
    render(<PortalLogin portal="shop" />);
    expect(screen.getByRole('link', { name: 'Apply to join Printly' }).getAttribute('href')).toBe('/shop/signup');
    submit();
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/admin'));
  });
  it('stops the normal sign-in flow when the application gate returns 429', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: {} }, { status: 429, headers: { 'Retry-After': '75' } })));
    render(<PortalLogin portal="shop" />);
    submit();
    expect((await screen.findByRole('alert')).textContent).toMatch(/too many sign-in attempts.*2 minutes/i);
    expect(mocks.signIn).not.toHaveBeenCalled();
  });
  it('uses the maintenance-safe admin gate and handles provider rate limits', async () => {
    mocks.signIn.mockResolvedValue({ data: { user: null }, error: { status: 429 } });
    render(<PortalLogin portal="admin" />);
    submit();
    expect((await screen.findByRole('alert')).textContent).toMatch(/too many sign-in attempts/i);
    expect(fetch).toHaveBeenCalledWith('/api/admin/login-attempt', expect.objectContaining({ method: 'POST' }));
  });
  it('refuses shop accounts in the admin portal', async () => {
    mocks.profile.mockResolvedValue({ data: { role: 'shop_staff' }, error: null });
    render(<PortalLogin portal="admin" />);
    submit();
    await screen.findByText('This account does not have administrator access.');
    expect(mocks.revoke).toHaveBeenCalledWith('session-token', 'local');
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  it('clears the newly created session if the profile lookup throws', async () => {
    mocks.profile.mockRejectedValue(new Error('network failure'));
    render(<PortalLogin portal="shop" />);
    submit();
    expect((await screen.findByRole('alert')).textContent).toMatch(/account could not be verified/i);
    expect(mocks.revoke).toHaveBeenCalledWith('session-token', 'local');
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  it('warns when revocation fails even if the SDK cleanup appears successful', async () => {
    mocks.profile.mockResolvedValue({ data: { role: 'shop_staff' }, error: null });
    mocks.revoke.mockRejectedValue(new Error('network failure'));
    render(<PortalLogin portal="admin" />);
    submit();
    expect((await screen.findByRole('alert')).textContent).toMatch(/sign-out could not be fully confirmed.*device private/i);
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});

it('only sends an explicitly granted non-admin identity to the billing portal', async () => {
  vi.stubEnv('NEXT_PUBLIC_INKSETT_BILLING','1');
  try {
    mocks.profile.mockResolvedValue({data:{role:'customer'},error:null});
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>Response.json(url==='/api/admin/billing'?{billingOnly:true}:{ok:true})));
    render(<PortalLogin portal="admin" />);submit();
    await waitFor(()=>expect(mocks.replace).toHaveBeenCalledWith('/admin/billing'));
    expect(mocks.replace).not.toHaveBeenCalledWith('/admin');
  } finally { vi.unstubAllEnvs(); }
});

it.each([
  ['admin', 'admin', '/admin/subscriptions?pg=1', '/admin/subscriptions?pg=1'],
  ['shop', 'shop_staff', '/shop/subscription?pg=1', '/shop/subscription?pg=1'],
  ['admin', 'customer', '/admin/subscriptions?pg=1', '/admin/billing?pg=1'],
  ['admin', 'customer', '/admin/billing?pg=1', '/admin/billing?pg=1'],
  ['shop', 'shop_staff', '/admin/subscriptions?pg=1', '/shop'],
  ['admin', 'admin', 'https://external.invalid/?pg=1', '/admin'],
] as const)('resolves the %s portal for %s with %s safely', async (portal, role, next, dest) => {
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_PAY_DASHBOARD', '1');
  vi.stubEnv('NEXT_PUBLIC_INKSETT_BILLING', '1');
  vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '0');
  vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'production');
  try {
    mocks.search = new URLSearchParams({ next }).toString();
    mocks.profile.mockResolvedValue({ data: { role }, error: null });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url === '/api/admin/billing' ? { billingOnly: true } : { ok: true })));
    render(<PortalLogin portal={portal} />);
    submit();
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(dest));
    expect(mocks.replace).toHaveBeenCalledOnce();
  } finally { vi.unstubAllEnvs(); }
});
