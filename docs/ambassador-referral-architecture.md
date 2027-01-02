# Campus&Me — Referral Loop, Ambassador System & Fraud Detection
## Technical Architecture for Implementation

**Status:** Approved architecture — ready for implementation
**Audience:** Coding agent (Codex / OpenCode / GitHub Copilot / similar)
**Stack (confirmed):** Next.js 14 (App Router), Supabase (PostgreSQL + RLS + Storage + Edge Functions), Paystack, Vercel (deploy + cron), Sentry, PostHog

---

## 0. Before You Write Any Code

This document defines two **separate, independently-run systems** that share some infrastructure:

1. **The Ambassador System** — a small group of recruited students, under a signed agreement, earning tiered/capped cash rewards for a fixed campaign window.
2. **The Referral Loop** — open to every registered user, flat per-action rewards, no individual payout (the payout is a ranked leaderboard prize pool at the end of a season).

They are NOT the same reward ledger. They must not be merged, and a user's ambassador-era referrals must NEVER count toward their referral-loop leaderboard points (see Section 6).

### 0.1 Mandatory first step: Schema Audit

Do not generate migrations from the illustrative table/column names in this document until you have:

1. Inspected the actual Supabase schema (`list_tables`, migration history).
2. Located the existing tables for: user profiles/auth, accommodation submissions/units/verification, marketplace listings, vendor profiles/status, and any existing admin role table.
3. Confirmed the real column names for "a vendor became verified," "a listing was created," and "an accommodation submission reached approved/verified status" — these are the trigger events this whole system hooks into.
4. Reported back a short mapping: *illustrative name in this doc → real name in the codebase*, and flagged any case where the real schema cannot cleanly support what's described here.

This project's established pattern is **admin-infrastructure and DB-constraints before user-facing flows** — follow that here too (Section 11 gives the build order).

### 0.2 Non-negotiable constraints carried over from project conventions

- Money is stored as **integer kobo**, never floating point. Points are stored as integer, with **1 point = 1 kobo of notional value** (not necessarily 1 point = 1 naira of *actual payable* naira — points are a scorekeeping unit for the loop leaderboard; see Section 5).
- Any cap, limit, or uniqueness rule is enforced at the **database level** (constraints, triggers, unique indexes) — never only in application code. This mirrors the existing 3-listing-cap trigger pattern already used for student sellers.
- RLS is mandatory on every new table. No client-trusted `user_id`, role, status, amount, or cap value — all sensitive mutations go through `SECURITY DEFINER` functions or server-side route handlers with verified authorization.
- Reuse the existing `admin_roles` table for admin/super_admin checks. Do not introduce a parallel admin flag.
- This system **reads** existing accommodation/marketplace/vendor status rather than duplicating that state. It listens for status transitions (via trigger or polling, per Section 9) rather than maintaining its own copy of "is this a verified vendor."

---

## 1. System Overview Diagram

```text
                        ┌────────────────────────┐
                        │   Referral Code Layer   │
                        │ (shared by both systems) │
                        └───────────┬────────────┘
                                    │
                ┌───────────────────┴───────────────────┐
                │                                         │
     ┌──────────▼──────────┐                 ┌───────────▼───────────┐
     │  AMBASSADOR SYSTEM    │                 │   REFERRAL LOOP        │
     │  (campaign-scoped,    │                 │   (open, ongoing,      │
     │   capped, contracted) │                 │    season-scoped)      │
     └──────────┬───────────┘                 └───────────┬───────────┘
                │                                           │
                │         ┌─────────────────────┐           │
                └────────►│  Action Tracking     │◄──────────┘
                          │  (registration,      │
                          │   vendor, listing,    │
                          │   accommodation,      │
                          │   transaction)        │
                          └──────────┬────────────┘
                                     │
                          ┌──────────▼────────────┐
                          │  Fraud Detection Layer  │
                          │  (flags, auto-block     │
                          │   payout pending review) │
                          └──────────┬────────────┘
                                     │
                          ┌──────────▼────────────┐
                          │  Reward Ledger          │
                          │  (kobo amounts,         │
                          │   points, caps,         │
                          │   payout records)       │
                          └────────────────────────┘
```

---

## 2. Core Shared Concept: Referral Attribution

Both systems use the **same underlying attribution mechanism** — a referral code tied to a referrer, captured via a referral link, attributed to a new user at registration, first-touch, no overwrite. This is deliberate reuse, not duplication.

### 2.1 Referral code ownership

A single `referral_codes` table backs both systems. A code's `code_type` determines which reward logic applies to referrals made with it.

```sql
create table referral_codes (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references profiles(id),
  code text not null unique,
  code_type text not null check (code_type in ('ambassador', 'standard')),
  ambassador_campaign_id uuid null references ambassador_campaigns(id),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_referral_codes_owner on referral_codes(owner_user_id);
```

- Every registered user automatically gets **one `standard` code** on account creation (for the referral loop) — this should be generated by a trigger on profile creation, not left to the client to request.
- An approved ambassador additionally gets **one `ambassador` code**, scoped to a specific `ambassador_campaign_id`.
- **A user can hold both.** This is exactly how the transition works (Section 6): their `ambassador` code stops earning once capped/campaign-ended; their `standard` code (which existed all along, unused until now) continues under referral-loop rules. No code deactivation/migration logic needed — the standard code was always there.

### 2.2 Referral capture flow (`/join?ref=CODE`)

Reuse the exact pattern from the existing referral-ambassador architecture doc already in this project (Section 6, "Referral Attribution Rules" and Section 11, "Next.js Application Architecture") — this document does not redefine cookie handling, attribution window, or the `/join` route; it extends that existing design to carry `code_type` through and to branch reward calculation accordingly. Confirm the existing `/join` route and attribution cookie logic from that prior spec are already built; if not, build them first per that document before proceeding with the reward logic below.

### 2.3 Referral event table (one row per attributed registration)

```sql
create table referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null references profiles(id),
  referee_user_id uuid not null unique references profiles(id),
  referral_code_id uuid not null references referral_codes(id),
  code_type text not null check (code_type in ('ambassador', 'standard')),
  ambassador_campaign_id uuid null references ambassador_campaigns(id),
  loop_season_id uuid null references referral_loop_seasons(id),
  attributed_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'qualified', 'rejected', 'flagged')),
  fraud_flag_id uuid null references fraud_flags(id),
  created_at timestamptz not null default now()
);

create unique index idx_referrals_referee on referrals(referee_user_id);
create index idx_referrals_referrer on referrals(referrer_user_id);
```

`referee_user_id` is globally unique — one person can only ever be referred once, by one referrer, under one code, regardless of system. This is the DB-level enforcement of "no self-referral chains, no re-attribution."

---

## 3. Action Tracking (shared by both systems)

Every rewardable action — registration, vendor approval, listing creation, accommodation verification, transaction completion — is recorded once, centrally, and both the ambassador and loop reward calculators read from the same table. This avoids duplicating "did this happen" logic in two places.

```sql
create table referee_actions (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid not null references referrals(id),
  action_type text not null check (
    action_type in (
      'registration',
      'profile_completed',
      'vendor_verified',
      'marketplace_listing_created',
      'accommodation_verified',
      'accommodation_transaction_completed'
    )
  ),
  source_entity_id uuid null, -- points at the vendor/listing/accommodation row that triggered this
  occurred_at timestamptz not null default now(),
  reward_calculated boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index idx_referee_action_unique
  on referee_actions(referral_id, action_type, source_entity_id);
```

The unique index prevents the same listing/vendor-approval/accommodation event from being counted twice toward reward (e.g., an admin re-triggering a status update should not double-pay).

**This table is written to ONLY by trusted server-side triggers/functions listening to the existing accommodation/marketplace/vendor tables (Section 9) — never by client code, never by the referrer or referee directly.**

---

## 4. Ambassador System

### 4.1 Campaigns (supports multiple, sequential)

```sql
create table ambassador_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft', 'active', 'ended')),
  -- tiered registration reward schedule, kobo
  tier1_max_referrals int not null default 50,
  tier1_reward_kobo bigint not null default 5000,   -- ₦50
  tier2_max_referrals int not null default 100,
  tier2_reward_kobo bigint not null default 3000,   -- ₦30
  tier3_reward_kobo bigint not null default 1000,   -- ₦10 (101+)
  vendor_reward_kobo bigint not null default 10000,      -- ₦100
  listing_reward_kobo bigint not null default 10000,     -- ₦100
  accommodation_reward_kobo bigint not null default 20000, -- ₦200
  transaction_reward_kobo bigint not null default 200000,  -- ₦2,000 (uncapped)
  created_by uuid null references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

All reward amounts are **columns on the campaign row, not hardcoded constants** — this is what "configurable, supports multiple sequential campaigns" means in practice. A future campaign can have different rates without a code change.

### 4.2 Ambassador profile (per campaign)

```sql
create table ambassadors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  ambassador_campaign_id uuid not null references ambassador_campaigns(id),
  status text not null default 'pending' check (
    status in ('pending', 'approved', 'suspended', 'deactivated')
  ),
  -- per-ambassador configurable cap, set at onboarding (your "confirmed per Ambassador at onboarding")
  reward_cap_kobo bigint not null,
  cumulative_reward_kobo bigint not null default 0, -- running total, excl. transactions
  cumulative_transaction_reward_kobo bigint not null default 0, -- separate, uncapped running total
  faculty text null,
  department text null,
  approved_by uuid null references profiles(id),
  approved_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, ambassador_campaign_id)
);
```

`reward_cap_kobo` is set per-ambassador at approval time — this directly implements "treat the cap as configurable per ambassador," not a single hardcoded number for all 5.

### 4.3 Ambassador reward calculation (server-side function)

Logical function: `calculate_ambassador_reward(referral_id uuid)`

Runs every time a new row lands in `referee_actions` for a referral where `code_type = 'ambassador'`. Must:

1. Look up the ambassador's campaign and current `cumulative_reward_kobo`.
2. If `action_type = 'registration'`: determine which tier applies based on **how many qualified registrations this ambassador already has** (count existing `referee_actions` of type `registration` for this ambassador's referrals, ordered by `occurred_at`) — apply `tier1_reward_kobo`, `tier2_reward_kobo`, or `tier3_reward_kobo` accordingly.
3. If `action_type` is `vendor_verified`, `marketplace_listing_created`, or `accommodation_verified`: apply the flat campaign rate — **not tiered**, and not subject to the registration-tier count.
4. If `action_type = 'accommodation_transaction_completed'`: apply `transaction_reward_kobo` and add to `cumulative_transaction_reward_kobo` — **this never touches the cap check**.
5. For all non-transaction actions: if `cumulative_reward_kobo + this_reward > reward_cap_kobo`, **do not pay this action under the ambassador system at all.** Instead, trigger the automatic demotion described in 4.3.1 below, and let this same action be picked up and rewarded under the referral loop's rules instead (via the user's pre-existing `standard` code — see Section 6), not paid partially or zero'd out silently.
6. Insert a row into `reward_ledger_entries` (Section 7) and update `cumulative_reward_kobo` — only for actions actually paid under the ambassador system (i.e., actions that landed at or under the cap).
7. Mark the `referee_actions` row `reward_calculated = true`.

### 4.3.1 Automatic demotion on cap reached (confirmed behavior)

The moment an action would push `cumulative_reward_kobo` over `reward_cap_kobo`:

1. **Do not pay that action under the ambassador system.**
2. Immediately set `ambassadors.status`-independent flag — add a new column `ambassador_codes.status = 'inactive'` on that ambassador's `referral_codes` row (the `ambassador`-type code specifically; their `standard` code is untouched and was already active per Section 2.1).
3. From this point forward, **any new referral attribution attempted via that ambassador's `ambassador` code should fail/redirect** — the `/join?ref=CODE` capture flow must check `referral_codes.status = 'active'` before attributing, and an inactive ambassador code should gracefully fall back to no attribution (or prompt the visitor to register without a referral code) rather than erroring.
4. **The action that triggered the cap breach itself, and all of that ambassador's existing referees going forward, continue generating value — but now exclusively through the ambassador's `standard` code and the referral loop's reward rules (Section 5), not the ambassador campaign's rates.** Concretely: once demoted, if one of their already-referred students later becomes a vendor, that reward is calculated under the active `referral_loop_seasons` row's `vendor_points`, not the ambassador campaign's `vendor_reward_kobo` — because the triggering action and everything after it is now being evaluated against the loop, not the campaign.
5. This is a **hard, one-way transition per ambassador** — once demoted, an ambassador's `ambassador` code does not reactivate even if, hypothetically, some later correction reduces their cumulative total. Demotion is final for that campaign.
6. The ambassador dashboard (Section 4.4) must clearly reflect this: show "Ambassador reward cap reached — your referral activity now earns under the standard Referral Loop" once `ambassadors.status` transitions, and surface their loop points/leaderboard position from that point forward instead of (or alongside) their now-frozen ambassador earnings summary.

This means `ambassadors` needs one more column:

```sql
alter table ambassadors add column demoted_at timestamptz null;
```

Set `demoted_at = now()` at the moment of demotion; this timestamp is also what Section 6's loop-points logic should treat as "this user's referrals/actions from this point on route through the loop."

This function must be idempotent — re-running it for an already-processed action must not double-pay. The unique index in Section 3 plus `reward_calculated` flag covers this.

### 4.4 Ambassador dashboard — data requirements

Per your confirmation: **earnings/cap progress + referee-level detail.**

Dashboard must show (server-side query, RLS-scoped to `auth.uid() = ambassadors.user_id`):

- Current `cumulative_reward_kobo` vs `reward_cap_kobo` (progress bar)
- Current `cumulative_transaction_reward_kobo` (shown separately, labeled as uncapped/additional)
- Campaign `starts_at`/`ends_at` and days remaining
- A table of **their own referees**: referee's masked identifier (not full name/contact — same privacy posture as the existing referral-ambassador doc's ambassador dashboard spec), registration date, actions completed (vendor/listing/accommodation badges), status (pending/qualified/flagged)
- Count of referrals per registration tier (e.g., "42 of your first 50 slots used")

**RLS requirement:** an ambassador can read only `ambassadors` and `referrals`/`referee_actions` rows where they are the referrer. Never another ambassador's data.

---

## 5. Referral Loop

### 5.1 Seasons (adjustable length, confirmed)

```sql
create table referral_loop_seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft', 'active', 'ended')),
  registration_points int not null default 100,
  vendor_points int not null default 100,
  listing_points int not null default 100,
  accommodation_points int not null default 200,
  downline_bonus_points int not null default 50,
  min_points_for_prize int not null default 1500,
  min_deep_action_referees_for_prize int not null default 3,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

All point values and the eligibility minimums are **columns, not constants** — this is the "leaderboard tiers not finalized yet" accommodation: you can stand up the season and start collecting points now, and add/adjust the actual prize tiers (Section 5.4) before the season ends without touching core logic.

**Note:** loop points are flat, not tiered (confirmed) — unlike the ambassador registration reward, there is no declining rate here. This is a deliberate difference: the loop's natural ceiling is that most regular users won't refer at ambassador-level volume in the first place, so the tiering's purpose doesn't apply.

### 5.2 Points ledger

```sql
create table loop_points_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  loop_season_id uuid not null references referral_loop_seasons(id),
  referral_id uuid null references referrals(id),
  points int not null,
  entry_type text not null check (
    entry_type in ('registration', 'vendor', 'listing', 'accommodation', 'downline_bonus')
  ),
  created_at timestamptz not null default now()
);

create index idx_loop_points_user_season on loop_points_entries(user_id, loop_season_id);
```

A user's total points for a season = `sum(points) where user_id = X and loop_season_id = Y`. Compute this as a view or materialized view (`loop_leaderboard_standings`), refreshed on write or on a cron schedule (your existing Vercel cron pattern) — do not require a live full-table scan on every dashboard load.

### 5.3 The downline bonus (one-time, first-generation only, capped)

**Exact rule, as you specified:** When a user's own direct referee (1st generation) makes their own first successful qualified registration (2nd generation), the **original referrer (not the 1st-gen referee)** receives a one-time `downline_bonus_points` (default 50) addition. This fires **once per 1st-gen referee**, never again for that same referee's subsequent referrals.

Logical function: `award_downline_bonus(first_gen_referral_id uuid)`

Trigger condition: a new row appears in `referrals` where `referrer_user_id` = the 1st-gen referee's `referee_user_id` (i.e., the 1st-gen person successfully referred someone).

```sql
-- conceptual trigger logic, not literal SQL:
-- on insert to referrals (new 2nd-gen referral):
--   find the referral row where referee_user_id = new.referrer_user_id  -- this identifies "who referred the 1st-gen referee"
--   if found, and no downline_bonus has already been paid for that 1st-gen referral:
--     insert into loop_points_entries (user_id = that referral's referrer_user_id,
--                                       entry_type = 'downline_bonus',
--                                       points = season.downline_bonus_points)
--     mark that 1st-gen referral's downline_bonus_paid = true
```

This requires one additional boolean column on `referrals`:

```sql
alter table referrals add column downline_bonus_paid boolean not null default false;
```

**Scope limits, enforced in the function, not left to convention:**
- Only applies within `code_type = 'standard'` referrals (loop-only, confirmed — never inside the ambassador system).
- Only fires on the 2nd-gen's **registration**, regardless of whether the 2nd-gen person later does anything deeper. Deeper 2nd-gen actions do **not** generate any further bonus to the 1st-gen or original referrer — this is the hard stop that keeps this a bounded one-time bonus, not an open downline.
- There is no 3rd-generation anything. The function only ever looks one level up (who referred the 1st-gen referee) — it must not recurse further.

### 5.4 Leaderboard prize tiers — placeholder, confirm before season end

Per your instruction, tiers aren't finalized. Build the **table structure** now so the leaderboard itself can go live, but leave actual tier amounts as an editable admin config, not hardcoded:

```sql
create table loop_prize_tiers (
  id uuid primary key default gen_random_uuid(),
  loop_season_id uuid not null references referral_loop_seasons(id),
  rank_from int not null,
  rank_to int not null,
  reward_kobo bigint not null,
  created_at timestamptz not null default now()
);
```

Admin UI: a simple form to add/edit tier rows (e.g., rank 1-1, rank 2-2, rank 3-3, rank 4-5, etc.) per season, before the season ends. Do not ship with hardcoded tier values from this document's earlier draft numbers — those were illustrative only and explicitly not finalized.

**Eligibility check at payout time:** a user at a given rank only receives that tier's `reward_kobo` if their total season points ≥ `min_points_for_prize` AND they have at least `min_deep_action_referees_for_prize` distinct referees with at least one non-registration action. If not met, skip to the next eligible rank (your existing "forfeits the prize, passes to next eligible" rule from the ambassador agreement — apply the same logic here).

### 5.5 Loop dashboard — explicitly NOT required per your answer

No personal ambassador-style dashboard needed for standard loop users beyond the public leaderboard and their own point total — do not build referee-level detail views for standard referral-loop users unless you decide otherwise later. This keeps scope tight per your confirmation in Section 5 of your message ("not needed in the referral loop system").

---

## 6. The Ambassador → Loop Transition (critical logic)

This is the mechanism that resolves "does ambassador-era referral count toward loop points" — split into two distinct cases, both confirmed:

**Case A — while still under cap (not yet demoted):** An ambassador's `ambassador`-type code only ever writes to `reward_ledger_entries` via the ambassador reward function (Section 4.3). It **never** writes to `loop_points_entries` during this period. Loop points stay zero for this user's ambassador-code activity, full stop.

**Case B — after automatic demotion (cap reached, Section 4.3.1):** From `demoted_at` onward, this is **no longer a "both exist side by side, pick which one to share" situation** — it is an automatic, forced handover. Specifically:

1. The ambassador's `ambassador` code is set `inactive` (Section 4.3.1) — it stops accepting new attribution entirely.
2. Their pre-existing `standard` code (Section 2.1, present since profile creation) becomes their only active referral mechanism from this point forward.
3. **Existing referees already attributed to their `ambassador` code before demotion keep generating `referee_actions` rows as normal** (e.g., a student they referred in week 1 who becomes a vendor in week 3, after the ambassador was demoted in week 2) — but because the ambassador's code is now inactive, Section 4.3.1 point 4 routes this reward calculation to the **active `referral_loop_seasons`** rates instead of the (now-frozen) campaign rates, and the resulting points land in `loop_points_entries`, not `reward_ledger_entries`.
4. Any brand-new referral this user makes after demotion is naturally attributed via their `standard` code anyway (since the `ambassador` code no longer accepts attribution) — this is the automatic part: they don't need to manually switch links or do anything, the system routes it for them once the ambassador code is deactivated.
5. **The ambassador dashboard should reflect this transition clearly** (per Section 4.4/4.3.1 point 6) so the person understands why their earnings summary changed from "ambassador cash reward" to "loop points" mid-stream, rather than this looking like a bug or a silent cutoff.

Loop point totals are therefore written by: (a) all `standard`-type referrals from any user, always, and (b) any post-demotion activity from a formerly-capped ambassador, per the routing in point 3 above. They are never written for an ambassador's pre-demotion, under-cap activity (Case A). This is enforced by Section 4.3's function writing exclusively to `reward_ledger_entries` while under cap, and the demotion trigger (4.3.1) flipping which function subsequent actions route through.

---

## 7. Unified Reward Ledger (payout record-keeping)

```sql
create table reward_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id),
  source_system text not null check (source_system in ('ambassador', 'loop_prize')),
  ambassador_campaign_id uuid null references ambassador_campaigns(id),
  loop_season_id uuid null references referral_loop_seasons(id),
  referral_id uuid null references referrals(id),
  action_type text null,
  amount_kobo bigint not null,
  status text not null default 'pending_payout' check (
    status in ('pending_payout', 'approved', 'paid', 'held_fraud_review', 'voided')
  ),
  held_by_fraud_flag_id uuid null references fraud_flags(id),
  created_at timestamptz not null default now()
);
```

This is the single table admin uses to actually run payouts (both ambassador cash and loop leaderboard prize cash) — one payout workflow, one export, regardless of which system generated the entry. Matches your existing accommodation referral/reward payout pattern (manual admin-recorded, off-platform transfer, per your overview doc's established "manual payout workflow").

---

## 8. Fraud Detection Layer

### 8.1 Proposed baseline signal set

Since you asked me to propose a baseline, here is a reasonable starting set — tune thresholds after real data, these are starting points:

| Signal | Detection logic | Why it matters |
|---|---|---|
| Same-device multi-registration | Two or more `referee_user_id` accounts created from the same device fingerprint/IP within a short window (e.g., 24h), attributed to the same referrer | Classic fake-account farming |
| Rapid action-after-registration | A deep action (vendor verified, listing created, accommodation submitted) completed within an implausibly short time after registration (e.g., <10 minutes) | Suggests pre-arranged/fake activity rather than genuine usage |
| Referrer-referee contact overlap | Referee's phone/email shares a pattern with the referrer's (same prefix, sequential numbers, disposable email domain) | Self-referral via secondary accounts |
| Burst referral pattern | A single referral code generating referrals at a rate far above the campaign/season's observed median (e.g., >10 in one hour) | Bulk/bot registration rather than organic in-person sharing |
| Listing/vendor churn | A marketplace listing or vendor status is created then immediately deleted/deactivated shortly after the reward would have been calculated | Gaming the one-time action reward without genuine intent to sell |
| Threshold-timed clustering | Multiple referees completing their *first* deep action within a very narrow window right before a leaderboard eligibility check or campaign cap deadline | Last-minute coordinated gaming of the eligibility bar |
| Duplicate referee across codes (should be structurally impossible per Section 2.3's unique index, but) | Any attempt to insert a second referral row for an already-referred `referee_user_id` | Direct attempt to bypass first-touch attribution |

Build these as scheduled checks (Vercel cron, matching existing pattern) that scan `referrals` and `referee_actions` for the patterns above, rather than trying to catch everything synchronously at write-time — synchronous fraud-checking on every action risks slowing down legitimate user flows.

### 8.2 Fraud flag table and auto-block behavior

```sql
create table fraud_flags (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid null references referrals(id),
  reward_ledger_entry_id uuid null references reward_ledger_entries(id),
  signal_type text not null,
  detail jsonb not null default '{}',
  status text not null default 'open' check (status in ('open', 'confirmed', 'dismissed')),
  reviewed_by uuid null references profiles(id),
  reviewed_at timestamptz null,
  created_at timestamptz not null default now()
);
```

**Per your confirmation — auto-block pending admin review:**
- Any `referrals` row that trips a signal gets `status = 'flagged'` and a linked `fraud_flags` row.
- Any `reward_ledger_entries` row tied to a flagged referral is created with `status = 'held_fraud_review'`, **not** `pending_payout` — it is structurally excluded from any payout export/batch until an admin changes `fraud_flags.status` to `'confirmed'` (voids the entry) or `'dismissed'` (releases it back to `pending_payout`).
- This must be enforced by the payout query itself (never include `held_fraud_review` rows), not just by UI convention — an admin accidentally viewing an unfiltered list should not be able to approve a held entry by mistake.

### 8.3 Admin fraud review screen

- List of open `fraud_flags`, joined with the referral/referee/action detail needed to judge it.
- One-click confirm (void the reward, keep the flag as a record) or dismiss (release for payout).
- This should sit inside the existing admin dashboard (your project already has an admin operations dashboard pattern for accommodation — extend it, don't build a new parallel admin app).

---

## 9. Integration With Existing Accommodation/Marketplace Systems

Per your confirmation, this system **reads** existing status, it does not duplicate it.

### 9.1 Required trigger points (to be mapped during Schema Audit, Section 0.1)

You need a Postgres trigger (or Supabase Database Webhook calling an Edge Function) firing on:

1. **Vendor verification** — whatever table/column currently marks a vendor as approved/verified in the existing marketplace schema. On transition to verified: look up whether this user was referred (`referrals` table, `referee_user_id` = this user), and if so, insert a `referee_actions` row with `action_type = 'vendor_verified'`.
2. **Marketplace listing creation** — **confirmed: first listing only.** The reward recognizes "became an active seller," not a per-listing payout. Enforce this in `record_referee_action`: before inserting an `action_type = 'marketplace_listing_created'` row for a referee, check whether that referee already has one such row for *any* `source_entity_id`, and skip the insert (and therefore the reward) if so — a referee's 2nd, 3rd, etc. listings must not generate additional reward under either the ambassador or loop system.
3. **Accommodation submission reaching verified/approved status** — whatever status transition in the existing accommodation schema marks a submission as verified and published (per the existing accommodation architecture doc already in this project, this is the `verification_status = 'approved'` transition).
4. **Accommodation transaction completion** — whatever status transition marks a rental as completed (per the existing accommodation model, `TRANSACTION_COMPLETED` or equivalent).

Each of these triggers should call a single shared function, e.g. `record_referee_action(user_id, action_type, source_entity_id)`, which:
- Checks if `user_id` has a row in `referrals` as a `referee_user_id`.
- If yes, inserts into `referee_actions` (respecting the unique index from Section 3).
- The insert on `referee_actions` itself should have an `after insert` trigger that calls the appropriate reward calculator (ambassador's `calculate_ambassador_reward` or the loop's points-award function), branching on the referral's `code_type`.

This keeps the integration point small and centralized — one shared function, called from four different existing-table triggers, rather than reward logic scattered across the accommodation and marketplace codebases.

---

## 10. RLS Policy Summary (per table)

| Table | Who can read | Who can write |
|---|---|---|
| `referral_codes` | Owner (own code only); admin (all) | System-generated on profile creation; admin for ambassador codes |
| `referrals` | Referrer (own referrals only, masked referee detail); admin (all) | Server-side function only (attribution flow) |
| `referee_actions` | Admin only (direct); surfaced to referrer via views/dashboards, not raw table access | Trusted trigger functions only (Section 9) |
| `ambassador_campaigns` | Public (active campaign terms readable); admin (full) | Admin only |
| `ambassadors` | Self (own row); admin (all) | Admin create/approve; self cannot edit `reward_cap_kobo`, `cumulative_reward_kobo`, `status` |
| `referral_loop_seasons` | Public (active season terms); admin (full) | Admin only |
| `loop_points_entries` | Self (own entries, for dashboard total); admin (all); public leaderboard view shows aggregated totals only, not row detail | System function only |
| `loop_prize_tiers` | Public (so users can see what they're playing for); admin (full) | Admin only |
| `reward_ledger_entries` | Self (own entries); admin (all) | System function create; admin-only status transitions |
| `fraud_flags` | Admin only | System function create; admin-only status update |

No table here allows a non-admin to write a status, amount, or cap field directly. This mirrors the existing project's established posture (per your agent-portal spec: "never trust a user_id, role, verification state... supplied by the browser").

---

## 11. Build Order (phased, per existing project convention)

**Phase 0 — Schema audit** (Section 0.1) — mandatory, blocks everything else.

**Phase 1 — Shared foundation**
- `referral_codes`, `referrals`, `referee_actions` tables + RLS
- `/join?ref=CODE` capture flow (verify/extend existing implementation per Section 2.2)
- `record_referee_action` shared function

**Phase 2 — Integration triggers**
- Hook into existing vendor/listing/accommodation/transaction status transitions (Section 9)
- Test: a test referee completing each action produces exactly one `referee_actions` row, no duplicates on re-trigger

**Phase 3 — Ambassador system**
- `ambassador_campaigns`, `ambassadors` tables + RLS
- `calculate_ambassador_reward` function, including tiered registration logic and per-ambassador cap enforcement
- Ambassador dashboard (earnings/cap progress + referee detail)
- Admin: campaign creation, ambassador approval workflow

**Phase 4 — Referral loop**
- `referral_loop_seasons`, `loop_points_entries`, `loop_prize_tiers` tables + RLS
- Points-award function (flat rate, per Section 5.2)
- Downline bonus function (Section 5.3) — build and test this in isolation with the exact one-time/one-generation constraints before wiring it into the main flow
- Public leaderboard view (aggregated, no raw row exposure)

**Phase 5 — Fraud detection**
- `fraud_flags` table
- Scheduled signal-detection jobs (Section 8.1) via Vercel cron
- Auto-block wiring: flagged referral → held reward ledger entries
- Admin fraud review screen

**Phase 6 — Unified payout**
- `reward_ledger_entries` admin payout view/export (excluding held/fraud rows)
- Manual payout recording (status → `paid`), matching existing accommodation payout pattern

**Phase 7 — QA**
- Test ambassador cap enforcement at exact boundary (last action before cap, first action after)
- Test automatic demotion end-to-end: an action that would exceed the cap triggers `demoted_at`, deactivates the `ambassador` code, and that same action (plus any subsequent action from that ambassador's existing or new referees) is rewarded under the active loop season's points instead of the campaign's kobo rates
- Test that a demoted ambassador's new post-demotion referral attempts via their old (now-inactive) ambassador link fail gracefully and do not silently fall through to double-attribution
- Test registration tier boundaries (exactly 50th, 51st, 100th, 101st referral)
- Test downline bonus fires exactly once per 1st-gen referee, never on subsequent referrals, never on 2nd-gen's deeper actions
- Test ambassador-type referral never produces a `loop_points_entries` row under any code path
- Test fraud-flagged entries are structurally excluded from payout queries
- Test RLS: ambassador cannot read another ambassador's data; loop user cannot read another user's raw points entries

---

## 12. Decisions Confirmed by Royal (for reference — do not re-litigate these)

1. **Cap-exceeding action handling: automatic demotion to the referral loop**, not partial/zero payout. Fully specified in Sections 4.3, 4.3.1, and 6 Case B. The capped ambassador is never simply cut off — their activity continues, just routed through the loop's reward rules from the moment of demotion onward.
2. **Marketplace listing reward: first listing only.** Enforced per-referee, not per-ambassador or per-season (Section 9.1 point 2).
3. **Downline bonus (50 points) and all loop base point values (registration 100, vendor 100, listing 100, accommodation 200) are final**, not placeholders — build against these exact numbers in `referral_loop_seasons`'s default column values (Section 5.1).

## 13. Remaining Open Decisions (confirm before or during build, not silently assumed)

1. **Loop prize tier values (rank-to-reward mapping)** — intentionally left as empty/placeholder config (Section 5.4); must be populated before the first season ends, not before it starts.
2. **Exact fraud signal thresholds** (10 referrals/hour, 10-minute action window, etc. in Section 8.1) — proposed defaults, tune after real campaign data.
3. **Whether demoted ambassadors should be notified** (push/email/in-app) at the exact moment of demotion, or only see it reflected passively on their dashboard next time they check — recommend an explicit notification given this is a meaningful status change affecting how they earn going forward, but confirm before building the notification trigger.

Do not let a coding agent silently pick these — surface them explicitly during implementation and get Royal's confirmation, same as this project's existing documents already instruct for other unresolved product decisions.