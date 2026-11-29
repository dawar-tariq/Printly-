// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ProgrammeEarnings } from './ProgrammeEarnings';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe('programme earnings demo', () => {
  it('labels seeded UPI as fictional and does not invent details for other recipients', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({offset:0,hasMore:false,records:[
      {kind:'affiliate',recipient_id:'05a74b20-10d2-4914-80b7-34ada3911f4b',recipient_email:'demo-asha@example.test',referring_shop_id:null,earnings_count:2,earned_paise:60000},
      {kind:'affiliate',recipient_id:'other',recipient_email:'other@example.test',referring_shop_id:null,earnings_count:1,earned_paise:30000},
    ]}),{status:200})));
    render(<ProgrammeEarnings/>);
    expect(await screen.findByText('asha@invalid.example')).toBeTruthy();
    expect(screen.getByText('Fictional UPI — do not pay')).toBeTruthy();
    expect(screen.getByText('Not collected')).toBeTruthy();
    expect(screen.getByText('₹600.00')).toBeTruthy();
  });
});
