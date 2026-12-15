import { snapshot } from '@/lib/printly-pay/server';
export const dynamic = 'force-dynamic';
export const GET = (request: Request) => snapshot(request, 'shop');
