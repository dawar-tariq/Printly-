import { notFound } from 'next/navigation';
import { ProgrammeEarnings } from '@/components/ProgrammeEarnings';

export const dynamic = 'force-dynamic';
export default function AdminAffiliatesPage() {
  if (process.env.PRINTLY_ISOLATED_TEST !== '1') notFound();
  return <ProgrammeEarnings />;
}
