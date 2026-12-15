'use client';
import { Suspense, lazy, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowRight, WalletCards } from 'lucide-react';
import { dashboardUrl, pgUiOn, PG_HOME, type Portal } from '@/lib/printly-pay/shared';
import styles from './Access.module.css';

const Dashboard = lazy(() => import('./Dashboard'));

type LinkProps = { portal: Portal; expanded?: boolean };
function EntryLink({ portal, expanded }: LinkProps) {
  const path = usePathname();
  const params = useSearchParams();
  const active = path === PG_HOME[portal] && params.get('pg') === '1';
  const admin = portal !== 'shop';
  if (expanded)
    return (
      <Link
        href={dashboardUrl(portal)}
        prefetch={false}
        className="mb-4 flex items-center gap-3 rounded-2xl border border-orange-200 bg-white p-4 text-sm font-bold text-orange-900"
      >
        <WalletCards size={20} />
        PG Dashboard
        <ArrowRight size={16} className="ml-auto" />
      </Link>
    );
  return (
    <Link
      prefetch={false}
      href={dashboardUrl(portal)}
      aria-current={active ? 'page' : undefined}
      className={
        styles.entry +
        (portal === 'billing' ? ' mb-3 ' : ' ') +
        'inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-bold transition-colors ' +
        (admin
          ? active
            ? 'bg-indigo-500 text-white'
            : 'bg-indigo-800 text-indigo-50 hover:bg-indigo-700'
          : active
            ? 'bg-orange-100 text-orange-900'
            : 'bg-orange-50 text-orange-800 hover:bg-orange-100')
      }
    >
      <WalletCards size={16} />
      PG Dashboard
    </Link>
  );
}
export function PgLink(props: LinkProps) {
  if (!pgUiOn()) return null;
  return (
    <Suspense fallback={null}>
      <EntryLink {...props} />
    </Suspense>
  );
}
function View({ children }: { children: ReactNode }) {
  const path = usePathname(),
    params = useSearchParams();
  const portal = (Object.keys(PG_HOME) as Portal[]).find((k) => PG_HOME[k] === path);
  if (!portal || params.get('pg') !== '1') return <>{children}</>;
  return <Dashboard key={portal} portal={portal} />;
}
// Mount either the existing page OR the dashboard, never both sets of data requests.
export function PgView({ children }: { children: ReactNode }) {
  if (!pgUiOn()) return <>{children}</>;
  return (
    <Suspense fallback={<p role="status">Opening Printly…</p>}>
      <View>{children}</View>
    </Suspense>
  );
}
