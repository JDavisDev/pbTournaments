import { notFound } from 'next/navigation';
import { MotionPreview } from './MotionPreview';

export const metadata = { title: 'Motion preview', robots: { index: false } };

/** The live motions on made-up data, for checking them on this computer. Not on the live site. */
export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <MotionPreview />;
}
