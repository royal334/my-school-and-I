import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

type AdminClient = SupabaseClient<any, "public", any>;

export type SeasonRow = {
  id: string;
  name: string;
  starts_at: string;
  ends_at: string;
  status: "draft" | "active" | "ended";
  registration_points: number;
  vendor_points: number;
  listing_points: number;
  accommodation_points: number;
  downline_bonus_points: number;
  min_points_for_prize: number;
  min_deep_action_referees_for_prize: number;
};

export type PrizeTierRow = {
  id: string;
  loop_season_id: string;
  rank_from: number;
  rank_to: number;
  reward_kobo: number;
};

export type Standing = {
  user_id: string;
  total_points: number;
  deep_action_referee_count: number;
  rank: number;
  eligible: boolean;
  display_name: string;
  full_name?: string | null;
  email?: string | null;
};

export type PrizeAllocation = {
  tier_id: string;
  rank_from: number;
  rank_to: number;
  reward_kobo: number;
  awarded_rank: number;
  user_id: string;
  display_name: string;
  full_name?: string | null;
  email?: string | null;
  total_points: number;
};

const DEEP_ACTION_TYPES = ["vendor", "listing", "accommodation"] as const;

export function maskDisplayName(name: string | null | undefined): string {
  if (!name?.trim()) return "Campus member";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.map((p) => `${p[0]?.toUpperCase() ?? ""}***`).join(" ");
}

export async function getActiveSeason(admin: AdminClient): Promise<SeasonRow | null> {
  const { data } = await admin
    .from("referral_loop_seasons")
    .select("*")
    .eq("status", "active")
    .order("starts_at", { ascending: false })
    .limit(1)
    .maybeSingle<SeasonRow>();
  return data ?? null;
}

/** Live standings grouped by user; computed from loop_points_entries (does not depend on matview freshness). */
export async function getSeasonStandings(
  admin: AdminClient,
  season: SeasonRow,
  opts: { includePrivate: boolean } = { includePrivate: false },
): Promise<Standing[]> {
  const { data: entries, error } = await admin
    .from("loop_points_entries")
    .select("user_id, referral_id, points, entry_type")
    .eq("loop_season_id", season.id);
  if (error) throw error;

  const byUser = new Map<string, { total_points: number; deepRefs: Set<string> }>();
  for (const e of (entries ?? []) as any[]) {
    const row = byUser.get(e.user_id) ?? { total_points: 0, deepRefs: new Set<string>() };
    row.total_points += Number(e.points || 0);
    if (DEEP_ACTION_TYPES.includes(e.entry_type) && e.referral_id) {
      row.deepRefs.add(String(e.referral_id));
    }
    byUser.set(e.user_id, row);
  }

  const userIds = Array.from(byUser.keys());
  const profilesById = new Map<string, { full_name: string | null; email: string | null }>();
  if (userIds.length) {
    for (let i = 0; i < userIds.length; i += 200) {
      const chunk = userIds.slice(i, i + 200);
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, full_name, email")
        .in("id", chunk);
      for (const p of (profiles ?? []) as any[]) {
        profilesById.set(p.id, { full_name: p.full_name ?? null, email: p.email ?? null });
      }
    }
  }

  const standings: Standing[] = Array.from(byUser.entries())
    .map(([user_id, row]) => {
      const profile = profilesById.get(user_id);
      const eligible =
        row.total_points >= Number(season.min_points_for_prize ?? 0) &&
        row.deepRefs.size >= Number(season.min_deep_action_referees_for_prize ?? 0);
      return {
        user_id,
        total_points: row.total_points,
        deep_action_referee_count: row.deepRefs.size,
        rank: 0,
        eligible,
        display_name: maskDisplayName(profile?.full_name),
        ...(opts.includePrivate
          ? { full_name: profile?.full_name ?? null, email: profile?.email ?? null }
          : {}),
      };
    })
    .sort((a, b) => b.total_points - a.total_points || a.user_id.localeCompare(b.user_id));

  // Competition ranking: ties share rank (matches loop_leaderboard_standings rank()).
  let lastPoints: number | null = null;
  let lastRank = 0;
  standings.forEach((s, idx) => {
    if (lastPoints === null || s.total_points !== lastPoints) {
      lastRank = idx + 1;
      lastPoints = s.total_points;
    }
    s.rank = lastRank;
  });

  return standings;
}

/**
 * Prize allocation: tiers sorted by rank; eligible users sorted by rank.
 * If a high-ranked user is ineligible, their prize forfeits and passes down to the
 * next eligible user (per architecture Section 5.4).
 */
export function allocatePrizes(standings: Standing[], tiers: PrizeTierRow[], includePrivate = false): PrizeAllocation[] {
  const eligible = standings.filter((s) => s.eligible);
  const sortedTiers = [...tiers].sort((a, b) => a.rank_from - b.rank_from || a.rank_to - b.rank_to);
  return sortedTiers.map((tier, idx) => {
    const s = eligible[idx];
    if (!s) return null;
    return {
      tier_id: tier.id,
      rank_from: tier.rank_from,
      rank_to: tier.rank_to,
      reward_kobo: Number(tier.reward_kobo),
      awarded_rank: s.rank,
      user_id: s.user_id,
      display_name: s.display_name,
      ...(includePrivate ? { full_name: s.full_name ?? null, email: s.email ?? null } : {}),
      total_points: s.total_points,
    };
  }).filter((x): x is PrizeAllocation => x !== null);
}

export async function getSeasonTiers(admin: AdminClient, seasonId: string): Promise<PrizeTierRow[]> {
  const { data, error } = await admin
    .from("loop_prize_tiers")
    .select("*")
    .eq("loop_season_id", seasonId)
    .order("rank_from", { ascending: true });
  if (error) throw error;
  return (data ?? []) as PrizeTierRow[];
}
