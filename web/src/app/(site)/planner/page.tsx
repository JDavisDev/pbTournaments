import { PageTitle } from '@/components/ui';
import { PublicPlanner } from './PublicPlanner';

export const metadata = {
  title: 'Tournament Planner',
  description:
    'Free pickleball tournament schedule planner: enter your courts, divisions, teams and formats and see every match laid onto the courts, when each division finishes, and whether you finish before closing. No account needed.',
};

export default function PlannerPage() {
  return (
    <>
      <PageTitle
        title="Tournament Planner"
        subtitle={
          <p className="max-w-3xl">
            How many courts do you need, and will you finish on time? Enter your divisions, how many teams you expect and
            how long matches take. Every match is laid onto the courts, so you can see when each division finishes. Free,
            no account needed.
          </p>
        }
      />
      <PublicPlanner />
    </>
  );
}
