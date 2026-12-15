// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AffiliatePreview } from './AffiliatePreview';

afterEach(cleanup);
describe('affiliate preview', () => {
  it('explains the recurring commission and distinguishes test signup from inactive commissions and payouts', () => {
    render(<AffiliatePreview />);
    expect(screen.getByText(/registration is being tested; commissions and payouts are not active/i)).toBeTruthy();
    expect(screen.getAllByText(/including renewals/i)).toBeTruthy();
    expect(screen.getByText(/Google login is not available yet/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /join the test programme/i }).getAttribute('href')).toBe('/affiliate/join');
  });
  it('does not offer fake admin payout or configuration actions', () => {
    render(<AffiliatePreview admin />);
    expect(screen.getByText(/No payment data or live ledger exists/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /pay|save/i })).toBeNull();
  });
});
