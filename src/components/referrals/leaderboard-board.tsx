'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePostHogAnalytics } from '@/hooks/posthog-events';
import { POSTHOG_EVENTS } from '@/utils/constants/constants';

type Season = {
  id: string;
  name: string;
  starts_at: string;
  ends_at: string;
  status: string;
  registration_points: number;
  vendor_points: number;
  listing_points: number;
  accommodation_points: number;
  downline_bonus_points: number;
  min_points_for_prize: number;
  min_deep_action_referees_for_prize: number;
};

type Standing = {
  user_id: string;
  total_points: number;
  deep_action_referee_count: number;
  rank: number;
  eligible: boolean;
  display_name: string;
};

type Tier = { id: string; rank_from: number; rank_to: number; reward_kobo: number };

type Allocation = Tier & { awarded_rank: number; display_name: string; total_points: number };

type LeaderboardData = {
  season: Season | null;
  standings: Standing[];
  tiers: Tier[];
  prizeAllocations: Allocation[];
  me: { rank: number | null; total_points: number; deep_action_referee_count: number; eligible: boolean } | null;
};

function moneyKobo(kobo: number) {
  return `₦${(Number(kobo || 0) / 100).toLocaleString()}`;
}

export function LeaderboardBoard() {
  const [data, setData] = useState<LeaderboardData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const { track } = usePostHogAnalytics();
  const trackedRef = useRef(false);

  useEffect(() => {
    fetch('/api/referrals/leaderboard')
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Failed to load leaderboard');
        setData(json);
        if (!trackedRef.current) {
          trackedRef.current = true;
          track(POSTHOG_EVENTS.leaderboardViewed, {
            season_id: json?.season?.id || null,
            season_status: json?.season?.status || null,
            has_rank: Boolean(json?.me?.rank),
          });
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [track]);

  if (loading) return <p className="text-sm text-muted-foreground">Loading leaderboard…</p>;
  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data?.season) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        No referral loop season is active yet. Check back soon.
      </div>
    );
  }

  const { season, standings, tiers, prizeAllocations, me } = data;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{season.name}</h2>
          <span className="text-xs rounded-full bg-muted px-2 py-1 capitalize">{season.status}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          {new Date(season.starts_at).toLocaleDateString()} – {new Date(season.ends_at).toLocaleDateString()}
        </p>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded bg-muted px-2 py-1">Registration: {season.registration_points} pts</span>
          <span className="rounded bg-muted px-2 py-1">Vendor: {season.vendor_points} pts</span>
          <span className="rounded bg-muted px-2 py-1">Listing: {season.listing_points} pts</span>
          <span className="rounded bg-muted px-2 py-1">Accommodation: {season.accommodation_points} pts</span>
          <span className="rounded bg-muted px-2 py-1">Downline bonus: {season.downline_bonus_points} pts</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Prize eligibility: at least {season.min_points_for_prize} points and {season.min_deep_action_referees_for_prize} referees with a deeper action.
          Identities are masked on the public board.
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          If a property you referred is rented out through Campus&Me, you&apos;ll be compensated under the referral loop system (accommodation points/rules for the active season).
        </p>
        {me && (
          <div className="rounded-lg border border-primary/30 bg-primary-50 dark:bg-primary-950/30 p-3 text-sm">
            Your season score: <strong>{me.total_points} pts</strong> · Rank:{' '}
            <strong>{me.rank ?? '—'}</strong> · Deep-action referees: {me.deep_action_referee_count} ·{' '}
            {me.eligible ? 'Eligible for prize' : 'Not yet prize-eligible'}
          </div>
        )}
        <Link href="/dashboard/profile" className="inline-block text-xs underline text-primary">
          Get your referral code
        </Link>
      </div>

      {tiers.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-base font-semibold">Prize tiers</h3>
          <div className="rounded-xl border border-border bg-card divide-y">
            {tiers.map((t) => (
              <div key={t.id} className="flex items-center justify-between p-3 text-sm">
                <span>Rank {t.rank_from}{t.rank_to !== t.rank_from ? `–${t.rank_to}` : ''}</span>
                <span className="font-medium">{moneyKobo(t.reward_kobo)}</span>
              </div>
            ))}
          </div>
          {prizeAllocations.length > 0 && (
            <div className="rounded-xl border border-border bg-card p-4 space-y-1 text-sm">
              <p className="font-medium">Projected prize allocation (eligible ranks only)</p>
              {prizeAllocations.map((a) => (
                <div key={a.id} className="flex justify-between text-muted-foreground">
                  <span>Rank {a.awarded_rank} · {a.display_name} ({a.total_points} pts)</span>
                  <span>{moneyKobo(a.reward_kobo)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="space-y-2">
        <h3 className="text-base font-semibold">Standings</h3>
        <div className="rounded-xl border border-border bg-card divide-y">
          {standings.length === 0 && <p className="p-4 text-sm text-muted-foreground">No points recorded yet.</p>}
          {standings.map((s) => (
            <div key={s.user_id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-8 text-center font-mono text-muted-foreground">#{s.rank}</span>
                <span className="truncate">{s.display_name}</span>
                {!s.eligible && <span className="text-xs rounded bg-muted px-1.5 py-0.5">Not eligible</span>}
              </div>
              <span className="font-medium">{s.total_points} pts</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
