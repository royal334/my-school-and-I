import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  allocatePrizes,
  getActiveSeason,
  getSeasonStandings,
  getSeasonTiers,
} from "@/utils/referrals/leaderboard";

// Public leaderboard (aggregated/masked only) + signed-in user's own summary.
export async function GET(request: Request) {
  try {
    const admin = createAdminClient();
    const { searchParams } = new URL(request.url);
    const seasonId = searchParams.get("season_id");

    let season = await getActiveSeason(admin);
    if (seasonId) {
      const { data } = await admin.from("referral_loop_seasons").select("*").eq("id", seasonId).maybeSingle<any>();
      if (!data) return NextResponse.json({ error: "Season not found" }, { status: 404 });
      season = data;
    }
    if (!season) return NextResponse.json({ season: null, standings: [], tiers: [], prizeAllocations: [] });

    const [standings, tiers] = await Promise.all([
      getSeasonStandings(admin, season, { includePrivate: false }),
      getSeasonTiers(admin, season.id),
    ]);
    const prizeAllocations = allocatePrizes(standings, tiers, false);

    // Signed-in user's own points/rank (no raw entry detail exposed publicly).
    const supabase = createClient(await cookies());
    const { data: { user } } = await supabase.auth.getUser();
    const me = user
      ? (() => {
          const s = standings.find((row) => row.user_id === user.id);
          return s
            ? { rank: s.rank, total_points: s.total_points, deep_action_referee_count: s.deep_action_referee_count, eligible: s.eligible }
            : { rank: null, total_points: 0, deep_action_referee_count: 0, eligible: false };
        })()
      : null;

    return NextResponse.json({
      season,
      standings,
      tiers,
      prizeAllocations,
      me,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load leaderboard" }, { status: 500 });
  }
}
