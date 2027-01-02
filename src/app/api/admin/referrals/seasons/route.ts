import { NextResponse } from "next/server";
import { requireAdmin, requireSuperAdmin } from "@/utils/supabase/admin-auth";

export async function GET() {
  try {
    const auth = await requireAdmin();
    if ("error" in auth) return auth.error;
    const { supabase } = auth;
    const { data, error } = await supabase.from("referral_loop_seasons").select("*").order("starts_at", { ascending: false });
    if (error) throw error;
    return NextResponse.json({ seasons: data || [] });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireSuperAdmin();
    if ("error" in auth) return auth.error;
    const body = await request.json();
    const payload = {
      name: String(body.name || "").trim(),
      starts_at: body.starts_at,
      ends_at: body.ends_at,
      status: body.status || "draft",
      registration_points: Number(body.registration_points ?? 100),
      vendor_points: Number(body.vendor_points ?? 100),
      listing_points: Number(body.listing_points ?? 100),
      accommodation_points: Number(body.accommodation_points ?? 200),
      downline_bonus_points: Number(body.downline_bonus_points ?? 50),
      min_points_for_prize: Number(body.min_points_for_prize ?? 1500),
      min_deep_action_referees_for_prize: Number(body.min_deep_action_referees_for_prize ?? 3),
    };
    if (!payload.name || !payload.starts_at || !payload.ends_at) {
      return NextResponse.json({ error: "name, starts_at and ends_at are required" }, { status: 400 });
    }
    const { supabase } = auth;
    const { data, error } = await supabase.from("referral_loop_seasons").insert(payload).select("*").single();
    if (error) throw error;
    return NextResponse.json({ season: data }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed" }, { status: 500 });
  }
}
