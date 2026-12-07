// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
vi.mock('next/link', () => ({ default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...props}>{children}</a> }));
import ShopSignupPage from './page';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); window.history.replaceState({}, '', '/'); });

function fillRequired() {
  fireEvent.change(screen.getByPlaceholderText('Owner / manager name'), { target: { value: 'Asha Khan' } });
  fireEvent.change(screen.getByPlaceholderText('shop@example.com'), { target: { value: 'asha@example.com' } });
  fireEvent.change(document.querySelector('input[type=password]')!, { target: { value: 'new-password-123' } });
  fireEvent.change(screen.getByPlaceholderText('99060 00000'), { target: { value: '9906000000' } });
  fireEvent.change(screen.getByPlaceholderText('Shop number, street, landmark'), { target: { value: 'Shop 4 Lal Chowk' } });
  fireEvent.change(screen.getByPlaceholderText('Srinagar'), { target: { value: 'Srinagar' } });
}

describe('name proof in onboarding', () => {
  it('explains that applying is free but shop access requires a subscription', () => {
    render(<ShopSignupPage />);
    expect(screen.getByText(/free to apply · shop subscription required for access/i)).toBeTruthy();
    expect(screen.getByText(/subscription payments to printly are separate/i)).toBeTruthy();
    expect(screen.queryByText(/use a different email for this shop application/i)).toBeNull();
    expect(screen.getByLabelText('Email *')).toBeTruthy();
    expect(screen.queryByText(/free to join/i)).toBeNull();
    expect(screen.queryByText(/printly never touches your money/i)).toBeNull();
  });

  it('does not ask for a photo or GSTIN when the name is available', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ duplicate: false })));
    render(<ShopSignupPage />);
    fireEvent.change(screen.getByLabelText('Shop name *'), { target: { value: 'Bright Prints' } });
    fillRequired();
    await screen.findByText('This name is available. No name proof is required.');
    expect(screen.queryByLabelText(/Shop photo/)).toBeNull();
    expect(screen.queryByLabelText(/GSTIN/)).toBeNull();
    expect(screen.queryByPlaceholderText('01ABCDE1234F1Z5')).toBeNull();
    expect((screen.getByRole('button', { name: /Continue/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it.each(['network loss', 'invalid success response'])('does not claim a failed application after %s', async (outcome) => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.startsWith('/api/shop/name-check')) return Response.json({ duplicate: false });
      if (outcome === 'network loss') throw new Error('connection lost');
      return Response.json({});
    }));
    render(<ShopSignupPage />);
    fireEvent.change(screen.getByLabelText('Shop name *'), { target: { value: 'Bright Prints' } });
    fillRequired();
    await screen.findByText('This name is available. No name proof is required.');
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    const consent = screen.getByRole('checkbox', { name: /I agree to the Terms/i }) as HTMLInputElement;
    expect(consent.checked).toBe(false);
    expect((screen.getByRole('button', { name: 'Submit application' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('link', { name: 'Terms & Conditions' }).getAttribute('href')).toBe('/terms');
    expect(screen.getByRole('link', { name: 'Privacy Policy' }).getAttribute('href')).toBe('/privacy');
    fireEvent.click(consent);
    expect((screen.getByRole('button', { name: 'Submit application' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByText(/could not confirm your application.*signing in before submitting again/i)).toBeTruthy();
    expect(screen.queryByText('Application received!')).toBeNull();
  });

  it('requires photo or GSTIN when the name matches an existing shop', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ duplicate: true })));
    render(<ShopSignupPage />);
    fireEvent.change(screen.getByLabelText('Shop name *'), { target: { value: 'Bright Prints' } });
    fillRequired();
    await screen.findByText('Another shop already uses this name');
    expect(screen.getByLabelText(/Shop photo/)).toBeTruthy();
    expect(screen.getByLabelText(/GSTIN \(instead of a photo\)/)).toBeTruthy();
    const next = screen.getByRole('button', { name: /Continue/ }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('01ABCDE1234F1Z5'), { target: { value: 'invalid' } });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('01ABCDE1234F1Z5'), { target: { value: '01ABCDE1234F1Z5' } });
    expect(next.disabled).toBe(false);
  });
});


describe('test-only programme code field', () => {
  it('hides the field on the live site', () => {
    vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '0');
    window.history.replaceState({}, '', '/shop/signup?referral=ABCDEF123456');
    render(<ShopSignupPage />);
    expect(screen.queryByLabelText('Referral code')).toBeNull();
  });
  it('loads one code from a test signup link', () => {
    vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST', '1');
    window.history.replaceState({}, '', '/shop/signup?referral=abcdef123456');
    render(<ShopSignupPage />);
    expect((screen.getByLabelText('Referral code') as HTMLInputElement).value).toBe('ABCDEF123456');
    expect(screen.queryByLabelText('Affiliate code')).toBeNull();
    expect(screen.queryByLabelText('Shop owner referral code')).toBeNull();
    expect(screen.getByText(/Rewards and payouts are not active/)).toBeTruthy();
  });
});
