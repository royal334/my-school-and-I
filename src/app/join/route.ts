import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { normalizeReferralCode, referralCookieOptions } from "@/utils/referrals/attribution";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = normalizeReferralCode(url.searchParams.get("ref"));

  // Always land on the student signup page. Invalid/missing codes just don't set a cookie.
  const destination = new URL("/signup", url.origin);
  const response = NextResponse.redirect(destination);

  if (!code) {
    // Clear any stale cookie if the link is malformed.
    response.cookies.set({ ...referralCookieOptions(), value: "", maxAge: 0 });
    return response;
  }

  // Only persist ACTIVE codes. Inactive ambassador codes fall back gracefully (no attribution).
  const admin = createAdminClient();
  const { data } = await admin
    .from("referral_codes")
    .select("id, status")
    .eq("code", code)
    .maybeSingle<{ id: string; status: string }>();

  if (!data || data.status !== "active") {
    response.cookies.set({ ...referralCookieOptions(), value: "", maxAge: 0 });
    return response;
  }

  const opts = referralCookieOptions();
  response.cookies.set({ ...opts, value: code });
  return response;
}
