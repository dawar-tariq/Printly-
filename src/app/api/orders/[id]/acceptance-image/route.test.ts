import { beforeEach, describe, expect, it, vi } from 'vitest';
const mock=vi.hoisted(()=>({access:vi.fn(),admin:vi.fn(),limit:vi.fn()}));
vi.mock('@/lib/draft-access',()=>({requestHasDraftAccess:mock.access}));
vi.mock('@/lib/supabase',()=>({createAdminSupabase:mock.admin}));
vi.mock('@/lib/rate-limit',()=>({enforceTrackingRateLimit:mock.limit}));
import { GET } from './route';
const params={params:Promise.resolve({id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'})};
beforeEach(()=>{vi.resetAllMocks();mock.limit.mockResolvedValue(null)});
describe('acceptance photo privacy',()=>{
 it('never exposes images from the tracking link alone',async()=>{mock.access.mockReturnValue(false);expect((await GET(new Request('https://example.test'),params)).status).toBe(403);expect(mock.admin).not.toHaveBeenCalled();});
 it('honors rate limiting before storage access',async()=>{mock.access.mockReturnValue(true);mock.limit.mockResolvedValue(new Response(null,{status:429}));expect((await GET(new Request('https://example.test'),params)).status).toBe(429);expect(mock.admin).not.toHaveBeenCalled();});
 it.each([{files:[]},{files:[{mime:'application/pdf'}]},{files:[{mime:'image/png'},{mime:'image/jpeg'}]}])('uses no private photo for unsupported file combinations',async({files})=>{mock.access.mockReturnValue(true);const signed=vi.fn();const query:any={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:{shop_id:'s',status:'queued',payment_status:'confirmed'}}),limit:async()=>({data:files})};mock.admin.mockReturnValue({from:()=>query,storage:{from:()=>({createSignedUrl:signed})}});expect((await GET(new Request('https://example.test'),params)).status).toBe(404);expect(signed).not.toHaveBeenCalled();});
 it('returns a short-lived no-store image only to the original browser for a single image',async()=>{mock.access.mockReturnValue(true);const signed=vi.fn().mockResolvedValue({data:{signedUrl:'https://qa.supabase.co/signed/image'}});const query:any={select:()=>query,eq:()=>query,maybeSingle:async()=>({data:{shop_id:'s',status:'queued',payment_status:'confirmed'}}),limit:async()=>({data:[{mime:'image/png',storage_path:'private/image.png'}]})};mock.admin.mockReturnValue({from:()=>query,storage:{from:()=>({createSignedUrl:signed})}});const res=await GET(new Request('https://example.test'),params);expect(res.status).toBe(302);expect(res.headers.get('cache-control')).toContain('no-store');expect(res.headers.get('referrer-policy')).toBe('no-referrer');expect(signed).toHaveBeenCalledWith('private/image.png',30);});

});
it('uses a final sheet from a multi-sheet custom photo order, never an unrelated image',async()=>{
 mock.access.mockReturnValue(true);const signed=vi.fn().mockResolvedValue({data:{signedUrl:'https://qa.supabase.co/signed/final-sheet'}});
 const files=[{id:'first',mime:'image/png',storage_path:'private/final-sheet-1.png',original_name:'Photos-30-passport-photo-A4-sheet-1-300dpi.png'},{id:'second',mime:'image/png',storage_path:'private/final-sheet-2.png',original_name:'Photos-1-passport-photo-A4-sheet-2-300dpi.png'}];
 const items=[{file_id:'first',option:'photo:v2:passport:30:photo'},{file_id:'second',option:'photo:v2:passport:1:photo'}];
 mock.admin.mockReturnValue({from:(table:string)=>{const q:any={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{shop_id:'s',status:'queued',payment_status:'confirmed'}}),limit:async()=>({data:table==='order_items'?items:files})};return q},storage:{from:()=>({createSignedUrl:signed})}});
 expect((await GET(new Request('https://example.test'),params)).status).toBe(302);expect(signed).toHaveBeenCalledWith('private/final-sheet-1.png',30);
 items[1].option='not-a-photo';signed.mockClear();expect((await GET(new Request('https://example.test'),params)).status).toBe(404);expect(signed).not.toHaveBeenCalled();
});
