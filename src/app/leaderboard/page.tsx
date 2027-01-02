import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LeaderboardBoard } from '@/components/referrals/leaderboard-board';

export const metadata = { title: 'Referral Loop Leaderboard | Campus&Me' };

export default function LeaderboardPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4">
      <Link href="/dashboard">
        <Button variant="ghost" size="sm"><ArrowLeft className="mr-2 h-4 w-4" />Back to Dashboard</Button>
      </Link>
      <div>
        <h1 className="text-3xl" style={{ fontFamily: 'var(--font-display)' }}>Referral loop leaderboard</h1>
        <p className="text-muted-foreground">Earn points for every qualifying action from students who sign up with your code.</p>
      </div>
      <LeaderboardBoard />
    </div>
  );
}
