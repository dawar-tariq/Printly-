import { snapshot, changeBrand } from '@/lib/printly-pay/server';
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => snapshot(request, 'admin');
export const PUT = changeBrand;
