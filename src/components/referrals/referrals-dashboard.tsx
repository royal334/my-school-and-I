'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ReferralCodeCard } from '@/components/referrals/referral-code-card';
import { usePostHogAnalytics } from '@/hooks/posthog-events';
import { POSTHOG_EVENTS } from '@/utils/constants/constants';

function moneyKobo(kobo: number) {
  return `₦${(Number(kobo || 0) / 100).toLocaleString()}`;
}

type LeaderboardData = {
  season: {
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
  } | null;
  tiers: { id: string; rank_from: number; rank_to: number; reward_kobo: number }[];
  me: { rank: number | null; total_points: number; deep_action_referee_count: number; eligible: boolean } | null;
};

export function ReferralsDashboard({ initialAmbassador, initialCodes }: { initialAmbassador: any; initialCodes: any[] }) {
  const [leaderboard, setLeaderboard] = useState<LeaderboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ambassadorData, setAmbassadorData] = useState<any>(null);
  const { track } = usePostHogAnalytics();
  const trackedRef = useRef(false);

  useEffect(() => {
    if (trackedRef.current) return;
    trackedRef.current = true;
    track(POSTHOG_EVENTS.referralsPageViewed, {
      has_ambassador_record: Boolean(initialAmbassador),
      referral_code_count: initialCodes?.length || 0,
    });
  }, [track, initialAmbassador, initialCodes]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch('/api/referrals/leaderboard');
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to load referral loop');
        if (mounted) setLeaderboard(json);
      } catch (e: any) {
        if (mounted) setError(e.message);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  // Load historical ambassador details only when a record exists (program is dormant).
  useEffect(() => {
    if (!initialAmbassador) return;
    let mounted = true;
    (async () => {
      try {
        const res = await fetch('/api/ambassadors/me');
        const json = await res.json();
        if (res.ok && mounted) setAmbassadorData(json);
      } catch {
        // ignore - ambassador section is informational only
      }
    })();
    return () => { mounted = false; };
  }, [initialAmbassador]);

  const ambassador = ambassadorData?.ambassador ?? initialAmbassador;
  const hasAmbassadorRecord = !!ambassador;
  const season = leaderboard?.season;
  const me = leaderboard?.me;
  const tiers = leaderboard?.tiers || [];

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Referrals</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Share your code, earn referral-loop points from verified actions, and track your rank.
        </p>
      </div>

      <ReferralCodeCard codes={initialCodes || []} />

      <section className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-medium">Your referral loop progress</h2>
          <Link href="/leaderboard" className="text-xs underline text-primary">View leaderboard</Link>
        </div>

        {loading && <p className="text-sm text-muted-foreground">Loading your season progress...</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}

        {!loading && !error && !season && (
          <p className="text-sm text-muted-foreground">No referral loop season is active yet. Your referral code still works for attribution.</p>
        )}

        {season && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-muted px-2 py-1 font-medium text-foreground">{season.name}</span>
              <span className="rounded-full bg-muted px-2 py-1 capitalize">{season.status}</span>
              <span className="text-muted-foreground">{new Date(season.starts_at).toLocaleDateString()} – {new Date(season.ends_at).toLocaleDateString()}</span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Your points" value={String(me?.total_points ?? 0)} />
              <Stat label="Your rank" value={me?.rank ? `#${me.rank}` : '—'} />
              <Stat label="Deep-action referees" value={String(me?.deep_action_referee_count ?? 0)} />
              <Stat label="Prize eligibility" value={me?.eligible ? 'Eligible' : 'Not yet'} />
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded bg-muted px-2 py-1">Registration: {season.registration_points} pt</span>
              <span className="rounded bg-muted px-2 py-1">Vendor: {season.vendor_points} pts</span>
              <span className="rounded bg-muted px-2 py-1">Listing: {season.listing_points} pts</span>
              <span className="rounded bg-muted px-2 py-1">Accommodation: {season.accommodation_points} pts</span>
              <span className="rounded bg-muted px-2 py-1">Downline bonus: {season.downline_bonus_points} pts</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Prize eligibility: at least {season.min_points_for_prize} points and {season.min_deep_action_referees_for_prize} referee(s) with a deeper action.
            </p>
            <p className="text-xs text-muted-foreground">
              If a property you referred is rented out through Campus&Me, you&apos;ll be compensated under the referral loop system (accommodation points/rules for the active season).
            </p>
          </div>
        )}
      </section>

      {tiers.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4 space-y-2">
          <h2 className="font-medium">Prize tiers</h2>
          <div className="divide-y">
            {tiers.map((t) => (
              <div key={t.id} className="flex items-center justify-between py-2 text-sm">
                <span>Rank {t.rank_from}{t.rank_to !== t.rank_from ? `–${t.rank_to}` : ''}</span>
                <span className="font-medium">{moneyKobo(t.reward_kobo)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {hasAmbassadorRecord && (
        <section className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div>
            <h2 className="font-medium">Ambassador program (dormant)</h2>
            <p className="text-sm text-muted-foreground">The ambassador program is not currently active. New applications are paused. Your historical record is shown below.</p>
          </div>
          <div className="text-sm text-muted-foreground space-y-1">
            <p>Status: <span className="font-medium text-foreground">{ambassador.status}</span>{ambassador.demoted_at ? ' (demoted to referral loop)' : ''}</p>
            <p>Campaign: {ambassador.ambassador_campaigns?.name || '—'}</p>
          </div>
          {ambassador.status === 'approved' && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Total earned" value={moneyKobo(ambassador.cumulative_reward_kobo)} />
              <Stat label="Reward cap" value={moneyKobo(ambassador.reward_cap_kobo)} />
              <Stat label="Remaining cap" value={moneyKobo(Math.max(0, Number(ambassador.reward_cap_kobo || 0) - Number(ambassador.cumulative_reward_kobo || 0)))} />
              <Stat label="Tx rewards" value={moneyKobo(ambassador.cumulative_transaction_reward_kobo)} />
            </div>
          )}
          {ambassadorData?.rewards?.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-medium">Historical reward entries</h3>
              {ambassadorData.rewards.map((rw: any, i: number) => (
                <div key={i} className="flex items-center justify-between text-sm border rounded-lg px-3 py-2">
                  <span className="text-muted-foreground">{rw.action_type || 'reward'} · {new Date(rw.created_at).toLocaleDateString()}</span>
                  <span className="font-medium">{moneyKobo(rw.amount_kobo)} <span className="text-xs text-muted-foreground">({rw.status})</span></span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        Points are based on verified qualifying actions. Prizes are reviewed and paid manually by the admin.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
    </div>
  );
}
