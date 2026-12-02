import { PageTitle } from '@/components/ui';
import { AdminTournaments } from './AdminTournaments';

export const metadata = { title: 'Platform admin', robots: { index: false } };

export default function AdminPage() {
  return (
    <>
      <PageTitle title="All tournaments" subtitle="Platform admin: find any tournament on the site, archive it, or delete an abandoned one." />
      <AdminTournaments />
    </>
  );
}
