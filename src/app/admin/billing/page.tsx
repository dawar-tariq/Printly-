import { notFound, redirect } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { SignOutButton } from '@/components/SignOutButton';
import { getSessionProfile } from '@/lib/api';
import { billingEnabled, delegated } from '@/lib/inksett-billing';
import Subscriptions from '../(console)/subscriptions/page';
export const dynamic = 'force-dynamic';
// Deliberately outside (console): a billing-only identity must never see the full admin navigation.
export default async function BillingPage() {
  if (!billingEnabled()) notFound();
  const session = await getSessionProfile();
  if (!session) redirect('/admin/login?next=/admin/billing');
  if (session.profile?.role === 'admin') redirect('/admin/subscriptions');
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
        <Subscriptions />
      </main>
    </div>
  );
}
