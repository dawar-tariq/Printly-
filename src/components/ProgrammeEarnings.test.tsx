// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ProgrammeEarnings } from './ProgrammeEarnings';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('programme earnings demo', () => {
  it('labels seeded UPI as fictional and does not invent details for other recipients', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({offset:0,hasMore:false,records:[
      {kind:'affiliate',recipient_id:'05a74b20-10d2-4914-80b7-34ada3911f4b',recipient_email:'demo-asha@example.test',referring_shop_id:null,earnings_count:2,earned_paise:60000},
      {kind:'affiliate',recipient_id:'other',recipient_email:'other@example.test',referring_shop_id:null,earnings_count:1,earned_paise:30000},
    ]}),{status:200})));
    render(<ProgrammeEarnings/>);
    expect(await screen.findByText('₹600.00')).toBeTruthy();
    expect(screen.getAllByText('Private to administrators')).toHaveLength(2);
    expect(screen.getByText('₹600.00')).toBeTruthy();
  });
  it('opens actual commission details when a recipient is tapped', async () => {
    const id='05a74b20-10d2-4914-80b7-34ada3911f4b';
    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => Promise.resolve(new Response(JSON.stringify(url.includes('/detail?') ? {paymentDetails:{account_name:'Asha Demo',upi_id:'asha@invalid.example',updated_at:'2026-11-01T00:00:00Z'},profile:{email:'demo-asha@example.test',code:'ABC123',status:'active',referred_shops:1},entries:[{purchase_id:'test-id',shop_name:'Demo Shop',term:'monthly',payment_paise:100000,commission_paise:30000,rate_percent:30,recorded_at:'2026-11-01T00:00:00Z'}],hasMore:false,offset:0} : {records:[{kind:'affiliate',recipient_id:id,recipient_email:'demo-asha@example.test',referring_shop_id:null,earnings_count:1,earned_paise:30000}],hasMore:false,offset:0}),{status:200}))));
    render(<ProgrammeEarnings/>);
    fireEvent.click(await screen.findByRole('button',{name:/Asha.*View details/}));
    expect(await screen.findByText('Demo Shop')).toBeTruthy();
    expect(screen.getByText('₹1,000.00')).toBeTruthy();
    expect(screen.getByText('ABC123')).toBeTruthy();
    expect(screen.getByText('asha@invalid.example')).toBeTruthy();
    expect(screen.getByText('Fictional UPI — do not pay')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Close details'}));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
