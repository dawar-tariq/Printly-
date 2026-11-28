// @vitest-environment jsdom
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('./OwnerReferralProgress', () => ({ OwnerReferralProgress: () => <div>Real test progress</div> }));
import { ReferralPreview } from './ReferralPreview';

afterEach(cleanup);
describe('referral preview', () => {
  it('clearly identifies the public page as an inactive preview and explains all milestones', () => {
    render(<ReferralPreview />);
    expect(screen.getByText(/rewards and payouts are not active yet/i)).toBeTruthy();
    expect(screen.getByText('Six months free')).toBeTruthy();
    expect(screen.getByText('Unlock 10% bonuses')).toBeTruthy();
    expect(screen.getByText('One year free in total')).toBeTruthy();
    expect(screen.getAllByText(/including earlier referrals/i)).toBeTruthy();
  });
  it('offers a test link and real test progress', () => {
    render(<ReferralPreview owner />);
    expect(screen.getByRole('button', { name: /get test referral code/i })).toBeTruthy();
    expect(screen.getByText(/no reward or payment is created/i)).toBeTruthy();
    expect(screen.getByText('Real test progress')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /copy/i })).toBeNull();
  });
});
