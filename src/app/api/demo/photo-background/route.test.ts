import {afterEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({limit:vi.fn(async():Promise<Response|null>=>null),remove:vi.fn(async()=>new Response('png'))}));
vi.mock('@/lib/rate-limit',()=>({enforcePublicRateLimit:m.limit}));
vi.mock('@/lib/photo-background-poof-server',()=>({removePhotoBackground:m.remove}));
import {POST} from './route';
function setup(){vi.stubEnv('PRINTLY_ISOLATED_TEST','1');vi.stubEnv('VERCEL_PROJECT_ID','prj_wP9dOsgFjQjhHGYcAiC5qGA7bQD1');vi.stubEnv('POOF_API_KEY','test-only')}
function request(origin='https://printly-native-test.vercel.app'){return new Request('https://printly-native-test.vercel.app/api/demo/photo-background',{method:'POST',headers:{origin}})}
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();m.limit.mockResolvedValue(null)});
it('is disabled outside isolated QA',async()=>{setup();vi.stubEnv('VERCEL_PROJECT_ID','production');expect((await POST(request())).status).toBe(404);expect(m.remove).not.toHaveBeenCalled()});
it('requires same-origin request',async()=>{setup();expect((await POST(request('https://other.test'))).status).toBe(403);expect(m.remove).not.toHaveBeenCalled()});
it('rate limits before consuming provider credits',async()=>{setup();m.limit.mockResolvedValue(new Response('limit',{status:429}));expect((await POST(request())).status).toBe(429);expect(m.remove).not.toHaveBeenCalled()});
it('uses real Poof processing in QA without creating an order',async()=>{setup();expect((await POST(request())).status).toBe(200);expect(m.remove).toHaveBeenCalledWith(expect.any(Request),'test-only')});
