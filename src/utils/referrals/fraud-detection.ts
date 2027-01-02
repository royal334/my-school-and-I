import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

type AdminClient = SupabaseClient<any, "public", any>;

export type FraudCandidate = {
  referral_id: string;
  signal_type: string;
  detail: Record<string, unknown>;
};

export const FRAUD_THRESHOLDS = {
  rapidActionMinutes: Number(process.env.FRAUD_RAPID_ACTION_MINUTES ?? 10),
  burstReferralsPerHour: Number(process.env.FRAUD_BURST_REFERRALS_PER_HOUR ?? 10),
  clusterMinReferrals: Number(process.env.FRAUD_CLUSTER_MIN_REFERRALS ?? 3),
  clusterWindowMinutes: Number(process.env.FRAUD_CLUSTER_WINDOW_MINUTES ?? 30),
  churnHours: Number(process.env.FRAUD_CHURN_HOURS ?? 24),
  scanDays: Number(process.env.FRAUD_SCAN_DAYS ?? 30),
};

const DEEP_ACTIONS = ["vendor_verified", "marketplace_listing_created", "accommodation_verified"];
const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "tempmail.com", "10minutemail.com", "yopmail.com", "trashmail.com",
]);

function normPhone(v: unknown): string {
  return String(v ?? "").replace(/\D/g, "");
}

function normEmail(v: unknown): string {
  return String(v ?? "").trim().toLowerCase();
}

function inWindow(times: number[], windowMs: number, count: number): boolean {
  const sorted = [...times].sort((a, b) => a - b);
  for (let i = 0; i <= sorted.length - count; i++) {
    if (sorted[i + count - 1] - sorted[i] <= windowMs) return true;
  }
  return false;
}

/**
 * Scheduled signal detection over existing referral/action/profile data.
 * Notes:
 * - `same_device_multi_registration` cannot be evaluated until signup device/IP
 *   fingerprints are captured and stored (not currently in `profiles`).
 * - `duplicate_referee_across_codes` is structurally impossible via the unique
 *   index on `referrals(referee_user_id)`.
 * - Thresholds above are proposed defaults and are env-configurable for tuning.
 */
export async function detectFraudSignals(admin: AdminClient): Promise<FraudCandidate[]> {
  const cutoff = new Date(Date.now() - FRAUD_THRESHOLDS.scanDays * 86400_000).toISOString();
  const candidates: FraudCandidate[] = [];
  const add = (referral_id: string, signal_type: string, detail: Record<string, unknown>) =>
    candidates.push({ referral_id, signal_type, detail });

  const [{ data: referrals }, { data: actions }] = await Promise.all([
    admin.from("referrals").select("*").gte("created_at", cutoff).order("created_at", { ascending: false }).limit(5000),
    admin.from("referee_actions").select("*").gte("created_at", cutoff).order("created_at", { ascending: false }).limit(10000),
  ]);

  const refs = (referrals ?? []) as any[];
  const acts = (actions ?? []) as any[];
  if (refs.length === 0) return [];

  const refById = new Map(refs.map((r) => [r.id, r]));
  const actsByReferral = new Map<string, any[]>();
  for (const a of acts) {
    const arr = actsByReferral.get(a.referral_id) ?? [];
    arr.push(a);
    actsByReferral.set(a.referral_id, arr);
  }

  const userIds = Array.from(new Set([
    ...refs.map((r) => r.referrer_user_id),
    ...refs.map((r) => r.referee_user_id),
  ].filter(Boolean)));
  const profilesById = new Map<string, any>();
  for (let i = 0; i < userIds.length; i += 200) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, full_name, email, phone_number, created_at")
      .in("id", userIds.slice(i, i + 200));
    for (const p of (profiles ?? []) as any[]) profilesById.set(p.id, p);
  }

  // 1. rapid_action_after_registration + 2. contact_overlap + 4. listing/vendor churn
  const sourceIds = {
    vendor: acts.filter((a) => a.action_type === "vendor_verified" && a.source_entity_id).map((a) => a.source_entity_id),
    listing: acts.filter((a) => a.action_type === "marketplace_listing_created" && a.source_entity_id).map((a) => a.source_entity_id),
  };
  const vendorsById = new Map<string, any>();
  const listingsById = new Map<string, any>();
  if (sourceIds.vendor.length) {
    for (let i = 0; i < sourceIds.vendor.length; i += 200) {
      const { data } = await admin.from("vendors").select("id, is_approved, updated_at").in("id", sourceIds.vendor.slice(i, i + 200));
      for (const v of (data ?? []) as any[]) vendorsById.set(v.id, v);
    }
  }
  if (sourceIds.listing.length) {
    for (let i = 0; i < sourceIds.listing.length; i += 200) {
      const { data } = await admin.from("marketplace_listings").select("id, status, updated_at").in("id", sourceIds.listing.slice(i, i + 200));
      for (const l of (data ?? []) as any[]) listingsById.set(l.id, l);
    }
  }

  const churnMs = FRAUD_THRESHOLDS.churnHours * 3600_000;
  for (const r of refs) {
    const referrer = profilesById.get(r.referrer_user_id);
    const referee = profilesById.get(r.referee_user_id);
    const refereeCreated = referee?.created_at ? Date.parse(referee.created_at) : null;

    // Contact overlap (conservative: exact phone/email, shared email local part, disposable domain)
    if (referrer && referee) {
      const rp = normPhone(referrer.phone_number);
      const ep = normPhone(referee.phone_number);
      const re = normEmail(referrer.email);
      const ee = normEmail(referee.email);
      const exactPhone = rp.length >= 7 && rp === ep;
      const exactEmail = re && ee && re === ee;
      const domain = ee.split("@")[1] || "";
      const disposable = DISPOSABLE_EMAIL_DOMAINS.has(domain);
      if (exactPhone || exactEmail || disposable) {
        add(r.id, "referrer_referee_contact_overlap", { exact_phone: exactPhone, exact_email: exactEmail, disposable_email_domain: disposable });
      }
    }

    for (const a of (actsByReferral.get(r.id) ?? [])) {
      const occurred = a.occurred_at ? Date.parse(a.occurred_at) : null;
      if (DEEP_ACTIONS.includes(a.action_type) && refereeCreated && occurred !== null && occurred - refereeCreated < FRAUD_THRESHOLDS.rapidActionMinutes * 60_000) {
        add(r.id, "rapid_action_after_registration", { action_type: a.action_type, minutes_after_signup: Math.round((occurred - refereeCreated) / 60_000) });
      }
      if (a.action_type === "vendor_verified" && a.source_entity_id) {
        const v = vendorsById.get(a.source_entity_id);
        if (v && v.is_approved === false && v.updated_at && occurred !== null && Date.parse(v.updated_at) - occurred <= churnMs) {
          add(r.id, "listing_vendor_churn", { entity: "vendor", vendor_id: v.id, hours_after_reward: Math.round((Date.parse(v.updated_at) - occurred) / 3600_000) });
        }
      }
      if (a.action_type === "marketplace_listing_created" && a.source_entity_id) {
        const l = listingsById.get(a.source_entity_id);
        if (l && l.status !== "active" && l.updated_at && occurred !== null && Date.parse(l.updated_at) - occurred <= churnMs) {
          add(r.id, "listing_vendor_churn", { entity: "listing", listing_id: l.id, status: l.status, hours_after_reward: Math.round((Date.parse(l.updated_at) - occurred) / 3600_000) });
        }
      }
    }
  }

  // 3. burst_referral_pattern: >N referrals from one code in a rolling 1h window
  const byCode = new Map<string, number[]>();
  for (const r of refs) {
    if (!r.attributed_at) continue;
    const arr = byCode.get(r.referral_code_id) ?? [];
    arr.push(Date.parse(r.attributed_at));
    byCode.set(r.referral_code_id, arr);
  }
  const hourlyMs = 3600_000;
  const burstCount = FRAUD_THRESHOLDS.burstReferralsPerHour;
  for (const [codeId, times] of byCode.entries()) {
    if (!inWindow(times, hourlyMs, burstCount + 1)) continue;
    for (const r of refs.filter((x) => x.referral_code_id === codeId)) {
      add(r.id, "burst_referral_pattern", { referral_code_id: codeId, threshold: burstCount, window: "1h" });
    }
  }

  // 5. threshold_timed_clustering: >=N distinct referees' first deep action within a short window, per referrer
  const deepTimesByReferrer = new Map<string, number[]>();
  for (const r of refs) {
    const deep = (actsByReferral.get(r.id) ?? []).filter((a) => DEEP_ACTIONS.includes(a.action_type));
    if (deep.length === 0) continue;
    const first = Math.min(...deep.map((a) => Date.parse(a.occurred_at)).filter(Number.isFinite));
    if (!Number.isFinite(first)) continue;
    const arr = deepTimesByReferrer.get(r.referrer_user_id) ?? [];
    arr.push(first);
    deepTimesByReferrer.set(r.referrer_user_id, arr);
  }
  const clusterMs = FRAUD_THRESHOLDS.clusterWindowMinutes * 60_000;
  for (const [referrerId, times] of deepTimesByReferrer.entries()) {
    if (inWindow(times, clusterMs, FRAUD_THRESHOLDS.clusterMinReferrals)) {
      const affected = refs.filter((r) => r.referrer_user_id === referrerId && refById.has(r.id));
      for (const r of affected) {
        add(r.id, "threshold_timed_clustering", { referrer_user_id: referrerId, window_minutes: FRAUD_THRESHOLDS.clusterWindowMinutes, min_referees: FRAUD_THRESHOLDS.clusterMinReferrals });
      }
    }
  }

  return candidates;
}
