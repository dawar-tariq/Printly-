import { jsonError } from '@/lib/api';
import { enforcePublicRateLimit } from '@/lib/rate-limit';
import { removePhotoBackground } from '@/lib/photo-background-poof-server';

export const runtime = 'nodejs';
/** Deliberately restricted to the isolated QA site; never a public production proxy. */
export async function POST(req:Request){
 if(process.env.PRINTLY_ISOLATED_TEST!=='1'||process.env.VERCEL_PROJECT_ID!=='prj_wP9dOsgFjQjhHGYcAiC5qGA7bQD1'||new URL(req.url).hostname!=='printly-native-test.vercel.app')return jsonError(404,'not_found','Demo unavailable');
 if(req.headers.get('origin')!=='https://printly-native-test.vercel.app')return jsonError(403,'forbidden','Open the photo demo to use this tool.');
 const limited=await enforcePublicRateLimit(req,'file_processing');if(limited)return limited;
 const key=process.env.POOF_API_KEY;if(!key)return jsonError(503,'unavailable','Poof background removal is not configured yet.');
 return removePhotoBackground(req,key);
}
