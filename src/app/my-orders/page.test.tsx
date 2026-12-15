// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
vi.mock('next/link',()=>({default:({href,children,...props}:React.AnchorHTMLAttributes<HTMLAnchorElement>)=><a href={href} {...props}>{children}</a>}));
import MyOrders from './page';
import { rememberCustomerOrder } from '@/lib/customer-order-history';
afterEach(()=>{cleanup();localStorage.clear()});
it('offers saved tracking after the payment tab is closed',async()=>{const id='11111111-1111-4111-8111-111111111111';rememberCustomerOrder(id);sessionStorage.clear();render(<MyOrders/>);const link=await screen.findByRole('link',{name:new RegExp(id)});expect(link.getAttribute('href')).toBe(`/track/${id}`);expect(screen.getByText(/does not prove payment/)).toBeTruthy();});
