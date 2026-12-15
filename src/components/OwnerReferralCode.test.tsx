// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { OwnerReferralCode } from './OwnerReferralCode';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('test referral code UI', () => {
  it('shows a verified test code and a copyable link only after requesting it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'ABCDEF123456', url: 'https://printly-native-test.vercel.app/shop/signup?referral=ABCDEF123456' })));
    render(<OwnerReferralCode />);
    expect(screen.queryByLabelText('Test signup link')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Get test referral code' }));
    expect(await screen.findByText('ABCDEF123456')).toBeTruthy();
    expect((screen.getByLabelText('Test signup link') as HTMLInputElement).value).toContain('referral=ABCDEF123456');
    expect(screen.getByText(/no reward or payment is created/i)).toBeTruthy();
  });
  it('does not show an untrusted or mismatched link', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 'ABCDEF123456', url: 'https://elsewhere.test/shop/signup?referral=ABCDEF123456' })));
    render(<OwnerReferralCode />);
    fireEvent.click(screen.getByRole('button', { name: 'Get test referral code' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByLabelText('Test signup link')).toBeNull();
  });
  it('shows an actionable rejection without claiming a code was created', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { message: 'Only an approved shop owner can get a referral code.' } }, { status: 403 })));
    render(<OwnerReferralCode />);
    fireEvent.click(screen.getByRole('button', { name: 'Get test referral code' }));
    expect((await screen.findByRole('alert')).textContent).toContain('approved shop owner');
    expect(screen.queryByLabelText('Test signup link')).toBeNull();
  });
});
