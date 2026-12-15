// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { UpiProviderLogos } from './UpiProviderLogos';
afterEach(cleanup);
it('uses locally hosted provider logo assets instead of colored dots',()=>{render(<UpiProviderLogos/>);for(const name of ['Google Pay','PhonePe','Paytm'])expect(screen.getByRole('img',{name:`${name} logo`}).getAttribute('src')).toMatch(/^\/brands\/upi\/.+\.svg$/);});
