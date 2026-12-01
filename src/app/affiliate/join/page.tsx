import { notFound } from 'next/navigation';
import { AffiliateJoin } from '@/components/AffiliateJoin';

export const dynamic = 'force-dynamic';
export default function AffiliateJoinPage() {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') notFound();
  return <AffiliateJoin />;
}
