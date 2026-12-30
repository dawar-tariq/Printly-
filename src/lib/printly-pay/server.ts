import 'server-only';

// Retired custom gateway dashboard. Retain tombstones for old clients, without
// authenticating, querying payment data, or permitting branding mutations.
export const pgEnabled = () => false;
const removed = () => Response.json({ error: { code: 'gone', message: 'The custom payment gateway dashboard has been removed.' } }, { status: 410, headers: { 'Cache-Control': 'no-store' } });
export async function snapshot(_req: Request, _area: 'shop' | 'admin') { return removed(); }
export async function changeBrand(_req: Request) { return removed(); }
export async function publicName(_req: Request) { return removed(); }
