// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {RazorpayTestSettings} from './RazorpayTestSettings';
afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.unstubAllGlobals()});
it('is invisible outside isolated test opt-in',()=>{render(<RazorpayTestSettings area="shop"/>);expect(screen.queryByText('Razorpay · test setup')).toBe(null)});
it('saves shop test keys without local storage and clears secret fields',async()=>{
 vi.stubEnv('NEXT_PUBLIC_MERCHANT_RAZORPAY_TEST_SETTINGS','1');vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST','1');
 const stored=vi.spyOn(Storage.prototype,'setItem');const fetcher=vi.fn(async(_url:any,opts:any)=>Response.json(opts?.method==='PUT'?{configured:true,keySuffix:'1234',checkoutEnabled:true,webhookUrl:'https://printly-native-test.vercel.app/api/razorpay-test/webhook/version'}:{configured:false,checkoutEnabled:true}));vi.stubGlobal('fetch',fetcher);
 render(<RazorpayTestSettings area="shop"/>);fireEvent.click(screen.getByRole('button',{name:/Payment gateway/}));await screen.findByText(/No test credentials saved/);
 fireEvent.change(screen.getByLabelText('Test Key ID'),{target:{value:'rzp_test_1234'}});fireEvent.change(screen.getByLabelText('Test Key Secret'),{target:{value:'fictional-key-secret'}});fireEvent.change(screen.getByLabelText('Webhook signing secret'),{target:{value:'fictional-webhook-secret'}});
 fireEvent.click(screen.getByRole('button',{name:'Save test credentials'}));await screen.findByText(/Test credentials saved securely/);
 expect((screen.getByLabelText('Test Key Secret') as HTMLInputElement).value).toBe('');expect((screen.getByLabelText('Webhook signing secret') as HTMLInputElement).value).toBe('');expect(stored).not.toHaveBeenCalled();
 await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));expect(fetcher.mock.calls[1][0]).toBe('/api/shop/razorpay-test-settings');stored.mockRestore();
});
it.each(['shop','admin'] as const)('starts collapsed in %s settings, expands accessibly, and clears unsaved secrets on collapse',async area=>{
 vi.stubEnv('NEXT_PUBLIC_MERCHANT_RAZORPAY_TEST_SETTINGS','1');vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST','1');vi.stubGlobal('fetch',vi.fn(async()=>Response.json({configured:false,checkoutEnabled:false})));
 render(<RazorpayTestSettings area={area}/>);const toggle=screen.getByRole('button',{name:/Payment gateway/});expect(toggle.getAttribute('aria-expanded')).toBe('false');expect(screen.queryByLabelText('Test Key Secret')).toBeNull();expect(screen.getByAltText('Razorpay').getAttribute('src')).toBe('/brand/third-party/razorpay.svg');
 fireEvent.click(toggle);expect(toggle.getAttribute('aria-expanded')).toBe('true');fireEvent.change(screen.getByLabelText('Test Key Secret'),{target:{value:'unsaved-secret'}});fireEvent.click(toggle);fireEvent.click(toggle);expect((screen.getByLabelText('Test Key Secret') as HTMLInputElement).value).toBe('');await screen.findByText(/intentionally disabled/);
});
it('shows the specific save error instead of saying keys are not connected',async()=>{
 vi.stubEnv('NEXT_PUBLIC_MERCHANT_RAZORPAY_TEST_SETTINGS','1');vi.stubEnv('NEXT_PUBLIC_PRINTLY_ISOLATED_TEST','1');vi.stubGlobal('fetch',vi.fn(async(_url,init)=>init?.method==='PUT'?Response.json({error:{message:'Webhook secret must be at least 16 characters.'}},{status:422}):Response.json({configured:false,checkoutEnabled:false})));
 render(<RazorpayTestSettings area="admin"/>);fireEvent.click(screen.getByRole('button',{name:/Payment gateway/}));await screen.findByText(/No test credentials saved/);
 fireEvent.change(screen.getByLabelText('Test Key ID'),{target:{value:'rzp_test_1234'}});fireEvent.change(screen.getByLabelText('Test Key Secret'),{target:{value:'fictional-secret'}});fireEvent.change(screen.getByLabelText('Webhook signing secret'),{target:{value:'fictional-webhook-secret'}});fireEvent.click(screen.getByRole('button',{name:'Save test credentials'}));expect(await screen.findByRole('status')).toHaveProperty('textContent','Webhook secret must be at least 16 characters.');
});
