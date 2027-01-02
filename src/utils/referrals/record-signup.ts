import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeReferralCode, type ReferralCodeRow } from "./attribution";

type AdminClient = SupabaseClient<any, "public", any>;

type RecordSignupReferralResult =
  | { attributed: false; reason: string }
  | { attributed: true; referralId: string; referrerUserId: string; codeType: string };

/**
 * Record a student signup attribution (first-touch, one-per-referee) and the
 * registration referee_action. Safe to call more than once for the same user.
 *
 * - Only active codes attribute.
 * - Self-referral is ignored.
 * - A referee can only ever be attributed once (referrals.referee_user_id unique).
 * - Registration action is recorded at the moment the referral row is created.
 *   If the referral row already existed, we still ensure the registration action
 *   exists (idempotent) so a partial earlier run self-heals.
 */
export async function recordStudentSignupReferral(opts: {
  admin: AdminClient;
  refereeUserId: string;
  rawCode: string | null | undefined;
}): Promise<RecordSignupReferralResult> {
  const code = normalizeReferralCode(opts.rawCode);
  if (!code) return { attributed: false, reason: "missing_or_invalid_code" };

  const { data: referralCode, error: codeError } = await opts.admin
    .from("referral_codes")
    .select("id, owner_user_id, code, code_type, ambassador_campaign_id, status")
    .eq("code", code)
    .maybeSingle<ReferralCodeRow>();

  if (codeError) throw codeError;
  if (!referralCode || referralCode.status !== "active") {
    return { attributed: false, reason: "inactive_or_unknown_code" };
  }
  if (referralCode.owner_user_id === opts.refereeUserId) {
    return { attributed: false, reason: "self_referral" };
  }

  // If this referee was already attributed, do not overwrite (first-touch wins).
  const { data: existing, error: existingError } = await opts.admin
    .from("referrals")
    .select("id, referrer_user_id, code_type")
    .eq("referee_user_id", opts.refereeUserId)
    .maybeSingle<{ id: string; referrer_user_id: string; code_type: string }>();

  if (existingError) throw existingError;

  let referralId: string;
  let referrerUserId: string;
  let codeType: string;

  if (existing) {
    referralId = existing.id;
    referrerUserId = existing.referrer_user_id;
    codeType = existing.code_type;
  } else {
    const insertRow = {
      referrer_user_id: referralCode.owner_user_id,
      referee_user_id: opts.refereeUserId,
      referral_code_id: referralCode.id,
      code_type: referralCode.code_type,
      ambassador_campaign_id: referralCode.ambassador_campaign_id,
      // loop_season_id is intentionally left null; loop points are awarded
      // against the active season at reward-calculation time.
      status: "pending" as const,
    };

    const { data: inserted, error: insertError } = await opts.admin
      .from("referrals")
      .insert(insertRow)
      .select("id, referrer_user_id, code_type")
      .single<{ id: string; referrer_user_id: string; code_type: string }>();

    if (insertError) {
      // Race / retry safety: unique referee_user_id means first-touch already won.
      if ((insertError as any).code === "23505") {
        const { data: raced } = await opts.admin
          .from("referrals")
          .select("id, referrer_user_id, code_type")
          .eq("referee_user_id", opts.refereeUserId)
          .maybeSingle<{ id: string; referrer_user_id: string; code_type: string }>();
        if (!raced) throw insertError;
        referralId = raced.id;
        referrerUserId = raced.referrer_user_id;
        codeType = raced.code_type;
      } else {
        throw insertError;
      }
    } else {
      referralId = inserted.id;
      referrerUserId = inserted.referrer_user_id;
      codeType = inserted.code_type;
    }
  }

  // Record the registration action at the moment the referral row is created.
  // Also run on the existing-referral path to self-heal a partial earlier run.
  // record_referee_action is idempotent (unique index + ON CONFLICT DO NOTHING)
  // and is the trusted path that triggers reward calculation.
  const { error: actionError } = await opts.admin.rpc("record_referee_action", {
    p_user_id: opts.refereeUserId,
    p_action_type: "registration",
    p_source_entity_id: opts.refereeUserId,
  });

  if (actionError) {
    // If we just created the referral row but couldn't record the action, surface
    // the error so the caller can decide (signup already succeeded at this point;
    // the action can be retried safely because both are idempotent).
    throw actionError;
  }

  return { attributed: true, referralId, referrerUserId, codeType };
}
