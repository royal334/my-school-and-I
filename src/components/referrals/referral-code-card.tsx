'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MoreVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePostHogAnalytics } from '@/hooks/posthog-events';
import { POSTHOG_EVENTS } from '@/utils/constants/constants';

export function ReferralCodeCard({ codes }: { codes: any[] }) {
  const [copied, setCopied] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const { track } = usePostHogAnalytics();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const standard = codes.find((c) => c.code_type === 'standard') || codes[0];

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(`${origin}/join?ref=${code}`);
      setCopied(code);
      track(POSTHOG_EVENTS.referralLinkCopied, { code_type: standard?.code_type || 'unknown' });
      setTimeout(() => setCopied(''), 1500);
    } catch {}
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Your referral code</h2>
          <p className="text-sm text-muted-foreground">Share your link. When a student signs up with it, you get credit for their qualifying actions and referral-loop points.</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="Referral options">
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => {
                setRulesOpen(true);
                track(POSTHOG_EVENTS.referralRulesViewed);
              }}
            >
              Referral loop rules
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {standard ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-2 rounded-lg bg-muted font-mono text-sm">{standard.code}</span>
          <button onClick={() => copy(standard.code)} className="px-3 py-2 rounded-lg border text-sm hover:bg-muted">
            {copied === standard.code ? 'Copied!' : 'Copy referral link'}
          </button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No referral code found yet. Refresh in a moment.</p>
      )}
      {codes.length > 1 && (
        <div className="text-xs text-muted-foreground space-y-1">
          {codes.filter((c) => c.code_type !== 'standard').map((c) => (
            <div key={c.code} className="flex items-center gap-2">
              <span className="font-mono">{c.code}</span>
              <span>({c.code_type}{c.status !== 'active' ? `, ${c.status}` : ''})</span>
            </div>
          ))}
          <p>
            Your standard code stays active even if an ambassador campaign code is deactivated or your cap is reached.
          </p>
        </div>
      )}
      <Link href="/leaderboard" className="inline-block text-xs text-primary underline">
        View referral loop leaderboard
      </Link>

      <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Referral loop rules</DialogTitle>
            <DialogDescription>
              How points are earned and when prizes are awarded.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm text-muted-foreground">
            <ul className="list-disc space-y-2 pl-5">
              <li>Share your referral link or code. When someone signs up with it, they are attributed to you.</li>
              <li>You earn points for qualifying actions completed by your referees during an active season (e.g. registration and deeper actions like vendor/listing/accommodation actions, as configured for the season).</li>
              <li>If a property you referred is rented out through Campus&Me, you can also be compensated under the referral loop system (based on the season&apos;s configured accommodation points/reward rules).</li>
              <li>Points count toward the active season leaderboard. Season dates, point values, and eligibility rules are shown on the leaderboard/referrals page.</li>
              <li>Prize eligibility may require a minimum number of points and a minimum number of referees who completed a deeper action.</li>
              <li>Prize tiers are based on rank at season end. Rewards are reviewed and paid manually by the admin.</li>
              <li>Fraudulent or self-referral activity can disqualify points/rewards. The standard referral code remains for attribution.</li>
            </ul>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
