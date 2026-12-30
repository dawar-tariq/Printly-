import {testSettings} from '@/lib/razorpay-merchant/settings';
export const runtime='nodejs';
export const GET=(req:Request)=>testSettings(req,'shop');
export const PUT=(req:Request)=>testSettings(req,'shop');

export const POST=(req:Request)=>testSettings(req,'shop');
