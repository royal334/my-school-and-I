import { NextResponse } from 'next/server';
import { requireAdmin, requireSuperAdmin } from '@/utils/supabase/admin-auth';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const { data, error } = await auth.supabase.from('referral_loop_seasons').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: 'Season not found' }, { status: 404 });
    return NextResponse.json({ season: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}

// Updating points/eligibility after points have been awarded does not retroactively
// recalculate existing loop_points_entries (they store the points at award time).
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const body = await request.json();
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    const textFields = ['name', 'status'] as const;
    const numberFields = [
      'registration_points',
      'vendor_points',
      'listing_points',
      'accommodation_points',
      'downline_bonus_points',
      'min_points_for_prize',
      'min_deep_action_referees_for_prize',
    ] as const;
    const dateFields = ['starts_at', 'ends_at'] as const;

    for (const f of textFields) if (body[f] !== undefined) payload[f] = String(body[f]).trim();
    for (const f of dateFields) if (body[f] !== undefined) payload[f] = body[f];
    for (const f of numberFields) {
      if (body[f] !== undefined) {
        const n = Number(body[f]);
        if (!Number.isFinite(n) || n < 0) {
          return NextResponse.json({ error: `${f} must be a non-negative number` }, { status: 400 });
        }
        payload[f] = Math.trunc(n);
      }
    }
    if (payload.status !== undefined && !['draft', 'active', 'ended'].includes(String(payload.status))) {
      return NextResponse.json({ error: 'status must be draft, active or ended' }, { status: 400 });
    }

    const { data, error } = await auth.supabase
      .from('referral_loop_seasons')
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ season: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
