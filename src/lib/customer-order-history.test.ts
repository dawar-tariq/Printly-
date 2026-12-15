// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { recentOrders, rememberCustomerOrder, clearCustomerOrders } from './customer-order-history';
const id='11111111-1111-4111-8111-111111111111';
beforeEach(()=>{localStorage.clear();vi.restoreAllMocks()});
it('keeps a tracking reference across tab closure, without contacts or credentials',()=>{expect(rememberCustomerOrder(id)).toBe(true);sessionStorage.clear();expect(recentOrders().map(o=>o.order_id)).toEqual([id]);rememberCustomerOrder(id);expect(recentOrders()).toHaveLength(1);expect(rememberCustomerOrder('../bad')).toBe(false);clearCustomerOrders();expect(recentOrders()).toEqual([])});
it('discards stale, future and malformed references and strips unexpected fields',()=>{const now=Date.now();localStorage.setItem('printly-recent-orders-v1',JSON.stringify([{order_id:id,saved_at:now-31*86400000},{order_id:id,saved_at:now+1000},{order_id:'bad',saved_at:now},{order_id:id,saved_at:now,contact:'private'}]));expect(recentOrders(now)).toEqual([{order_id:id,saved_at:now}]);});
it('fails safely if browser storage is unavailable',()=>{vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('disabled')});expect(rememberCustomerOrder(id)).toBe(false)});
