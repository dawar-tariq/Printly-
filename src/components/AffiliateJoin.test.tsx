// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const state = vi.hoisted(() => ({ signUp: vi.fn(), signInWithPassword: vi.fn() }));
vi.mock('next/link', () => ({ default: ({ children, href, ...props }: React.PropsWithChildren<{ href: string }>) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/supabase-client', () => ({ createBrowserSupabase: () => ({ auth: { signUp: state.signUp, signInWithPassword: state.signInWithPassword } }) }));
import { AffiliateJoin } from './AffiliateJoin';
beforeEach(() => { state.signUp.mockReset(); state.signInWithPassword.mockReset(); vi.stubGlobal('fetch', vi.fn()); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('affiliate test onboarding', () => {
  it('requires agreement before authentication and links both policies', () => {
    render(<AffiliateJoin />);
    expect(screen.getByRole('link', { name: 'terms and conditions' }).getAttribute('href')).toBe('/terms');
    expect(screen.getByRole('link', { name: 'privacy policy' }).getAttribute('href')).toBe('/privacy');
    expect((screen.getByRole('button', { name: 'Create test account' }) as HTMLButtonElement).disabled).toBe(true);
    expect(state.signUp).not.toHaveBeenCalled();
  });
  it('asks the user to verify email rather than registering without a session', async () => {
    state.signUp.mockResolvedValue({ error: null, data: { session: null } }); render(<AffiliateJoin />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'longpassword123' } });
    fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(screen.getByRole('button', { name: 'Create test account' }));
    await screen.findByText(/check your inbox/i); expect(fetch).not.toHaveBeenCalled();
  });
  it('uses verified sign-in and consent registration before showing the link', async () => {
    state.signInWithPassword.mockResolvedValue({ error: null, data: { session: {} } });
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ code: 'ABCDEF123456', status: 'active', url: 'https://printly-native-test.vercel.app/shop/signup?referral=ABCDEF123456' }), { status: 200 }));
    render(<AffiliateJoin />); fireEvent.click(screen.getByRole('button', { name: 'Already registered? Sign in' }));
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'longpassword123' } });
    fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(screen.getByRole('button', { name: 'Sign in and continue' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    expect(await screen.findByText('ABCDEF123456')).toBeTruthy();
    expect(screen.getByText(/No real commission or payout is generated/)).toBeTruthy();
  });
});
