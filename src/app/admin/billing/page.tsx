import { dashboardUrl } from '@/lib/printly-pay/shared';
import { pgEnabled } from '@/lib/printly-pay/server';
import { PgLink } from '@/components/printly-pay/Access';
import { notFound, redirect } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { SignOutButton } from '@/components/SignOutButton';
import { getSessionProfile } from '@/lib/api';
import { billingEnabled, delegated } from '@/lib/inksett-billing';
import Subscriptions from '../(console)/subscriptions/page';
export const dynamic = 'force-dynamic';
// Deliberately outside (console): a billing-only identity must never see the full admin navigation.
export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ pg?: string | string[] }>;
}) {
  if (!billingEnabled()) notFound();
  const showPg = pgEnabled() && (await searchParams).pg === '1';
  const session = await getSessionProfile();
  if (!session)
    redirect(
      showPg
        ? '/admin/login?next=' + encodeURIComponent(dashboardUrl('billing'))
        : '/admin/login?next=/admin/billing',
    );
  if (session.profile?.role === 'admin') redirect(showPg ? dashboardUrl('admin') : '/admin/subscriptions');
  if (!(await delegated(session))) notFound();
  return (
    <div className="min-h-screen bg-neutral-100">
      <header className="bg-indigo-950 text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4">
          <Logo href="/admin/billing" compactOnMobile inverse />
          <span className="chip bg-indigo-800 text-indigo-100">Subscription admin</span>
          <SignOutButton portal="admin" className="ml-auto" />
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4">
        <PgLink portal="billing" />
        <Subscriptions />
      </main>
    </div>
  );
}
