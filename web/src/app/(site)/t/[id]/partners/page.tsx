import { Suspense } from 'react';
import { Spinner } from '@/components/ui';
import { PartnerList } from './PartnerList';

export const metadata = { title: 'Find a partner' };

export default function PartnersPage({ params }: PageProps<'/t/[id]/partners'>) {
  return (
    <Suspense fallback={<Spinner />}>
      <PartnerList params={params} />
    </Suspense>
  );
}
