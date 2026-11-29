// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AffiliatePaymentDetails } from './AffiliatePaymentDetails';
afterEach(()=>{cleanup();vi.unstubAllGlobals()});
describe('test payment details form',()=>{
 it('saves and removes fictional details and warns against real UPI',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({details:null}))).mockResolvedValueOnce(new Response(JSON.stringify({details:{account_name:'Demo',upi_id:'demo@invalid.example',updated_at:'2026-11-01T00:00:00Z'}}))).mockResolvedValueOnce(new Response(JSON.stringify({details:null}))));
  render(<AffiliatePaymentDetails/>);fireEvent.change(await screen.findByLabelText('Account holder name'),{target:{value:'Demo'}});fireEvent.change(screen.getByLabelText('Fictional UPI ID'),{target:{value:'demo@invalid.example'}});fireEvent.click(screen.getByRole('button',{name:'Save test details'}));expect(await screen.findByText('Test details saved.')).toBeTruthy();expect(screen.getByText(/never enter your real bank/i)).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Remove'}));expect(await screen.findByText('Test details removed.')).toBeTruthy();expect(vi.mocked(fetch).mock.calls[1][1]).toMatchObject({method:'PUT'});
 });
 it('does not allow editing when the existing details could not be loaded',async()=>{vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('offline')));render(<AffiliatePaymentDetails/>);expect((await screen.findByRole('alert')).textContent).toContain('Could not load');await waitFor(()=>expect(screen.queryByRole('button',{name:'Save test details'})).toBeNull());});
});
