import { Suspense } from 'react';
import { Spinner } from '@/components/ui';
import { LiveSchedule } from './LiveSchedule';

export const metadata = { title: 'Live schedule' };

export default function LiveSchedulePage({ params }: PageProps<'/t/[id]/schedule'>) {
  return (
    <Suspense fallback={<Spinner />}>
      <LiveSchedule params={params} />
    </Suspense>
  );
}
