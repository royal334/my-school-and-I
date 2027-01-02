export const REFERRAL_COOKIE_NAME = "cm_ref";
export const REFERRAL_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export type ReferralCodeRow = {
  id: string;
  owner_user_id: string;
  code: string;
  code_type: "ambassador" | "standard";
  ambassador_campaign_id: string | null;
  status: "active" | "inactive";
};

export function normalizeReferralCode(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  if (!code) return null;
  // Allow only the characters we actually generate (A-Z0-9-), keep it bounded.
  if (!/^[A-Z0-9-]{4,32}$/.test(code)) return null;
  return code;
}

export function referralCookieOptions() {
  return {
    name: REFERRAL_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: REFERRAL_COOKIE_MAX_AGE_SECONDS,
  };
}
