import { Suspense } from 'react';
import { Spinner } from '@/components/ui';
import { MatchView } from './MatchView';

export default function MatchPage({ params }: PageProps<'/t/[id]/matches/[matchId]'>) {
  return (
    <Suspense fallback={<Spinner />}>
      <MatchView params={params} />
    </Suspense>
  );
}
