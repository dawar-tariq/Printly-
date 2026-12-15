// @vitest-environment jsdom
import React from 'react';
import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import { cleanup,render,screen } from '@testing-library/react';
vi.mock('next/link',()=>({default:({href,children}:React.PropsWithChildren<{href:string}>)=><a href={href}>{children}</a>}));
import { AffiliateDashboard } from './AffiliateDashboard';
beforeEach(()=>vi.stubGlobal('fetch',vi.fn()));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe('affiliate test dashboard',()=>{
  it('renders only real test totals and identifies them as test data',async()=>{
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({code:'ABCDEF123456',status:'active',url:'https://printly-native-test.vercel.app/shop/signup?referral=ABCDEF123456',referredShops:3,earnedPaise:6000,paidPaise:2000,availablePaise:4000}),{status:200}));
    render(<AffiliateDashboard/>);expect(await screen.findByText('₹60.00')).toBeTruthy();expect(screen.getByText('₹40.00')).toBeTruthy();expect(screen.getByText('₹20.00')).toBeTruthy();expect(screen.getByText(/not real earnings/i)).toBeTruthy();expect(screen.queryByText('₹6,240')).toBeNull();
  });
  it('shows an error instead of fake values when data is unavailable',async()=>{
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({error:{message:'Sign in to your affiliate account.'}}),{status:401}));
    render(<AffiliateDashboard/>);expect((await screen.findByRole('alert')).textContent).toContain('Sign in');expect(screen.queryByText('₹6,240')).toBeNull();
  });
});
