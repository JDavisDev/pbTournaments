import { notFound } from 'next/navigation';
import { isDemoMode } from '@/lib/config';
import { ScoreEntryPreview } from './ScoreEntryPreview';

export const metadata = { title: 'Score entry preview' };

/** A look at the score entry steps with sample teams. Local and demo sites only. */
export default function ScoreEntryPreviewPage() {
  if (!isDemoMode && process.env.NODE_ENV === 'production') notFound();
  return <ScoreEntryPreview />;
}
