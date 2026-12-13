import { PortalLogin } from '@/components/PortalLogin';

import { redirect } from 'next/navigation';
import { getSessionProfile } from '@/lib/api';
import { delegated } from '@/lib/inksett-billing';
import { pgEnabled } from '@/lib/printly-pay/server';
import { dashboardUrl, wantsBillingDashboard } from '@/lib/printly-pay/shared';

// Middleware handles existing super-admin sessions. A dedicated subscription
// admin must never be promoted to the general console, even for a PG deep link.
export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  if (pgEnabled() && wantsBillingDashboard((await searchParams).next)) {
    const session = await getSessionProfile();
    if (await delegated(session)) redirect(dashboardUrl('billing'));
  }
  return <PortalLogin portal="admin" />;
}
