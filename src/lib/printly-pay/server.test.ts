import {afterEach,expect,it,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {GET as admin,PUT as rename} from '@/app/api/admin/pg/route';
import {GET as shop} from '@/app/api/shop/pg/route';
import {GET as brand} from '@/app/api/printly-pay/brand/route';
import {pgEnabled} from './server';
import {pgUiOn} from './shared';
afterEach(()=>vi.unstubAllEnvs());
it('retires every dashboard endpoint even with historical flags enabled',async()=>{
 vi.stubEnv('NEXT_PUBLIC_PRINTLY_PAY_DASHBOARD','1');vi.stubEnv('PRINTLY_PAY_DASHBOARD_ENABLED','1');vi.stubEnv('PRINTLY_PAY_BRAND_ENABLED','1');
 expect(pgEnabled()).toBe(false);expect(pgUiOn()).toBe(false);
 for(const handler of [admin,rename,shop,brand]){const res=await handler(new Request('https://printly.test/api/retired'));expect(res.status).toBe(410);expect(res.headers.get('cache-control')).toBe('no-store');expect(await res.text()).not.toContain('payments');}
});
