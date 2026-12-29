import type { SupabaseClient } from '@supabase/supabase-js';

/** Number of days a marketplace listing stays active before expiring. */
export const LISTING_DURATION_DAYS = 30;

/** Returns the expiry timestamp for a newly created or relisted listing. */
export function getListingExpiryDate(): string {
  return new Date(Date.now() + LISTING_DURATION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export interface ListingSlotAllowance {
  availableSlots: number;
  maxListings: number;
}

/** Reads the seller's active-listing slot allowance, defaulting new sellers to 3. */
export async function getListingSlotAllowance(
  supabase: SupabaseClient,
  userId: string,
): Promise<ListingSlotAllowance> {
  const { data } = await supabase
    .from('marketplace_slot_usage')
    .select('available_slots, max_listings')
    .eq('user_id', userId)
    .maybeSingle();

  return {
    availableSlots: data?.available_slots ?? 3,
    maxListings: data?.max_listings ?? 3,
  };
}
