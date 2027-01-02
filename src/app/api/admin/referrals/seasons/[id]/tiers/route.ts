import { NextResponse } from 'next/server';
import { requireAdmin, requireSuperAdmin } from '@/utils/supabase/admin-auth';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const { data, error } = await auth.supabase
      .from('loop_prize_tiers')
      .select('*')
      .eq('loop_season_id', id)
      .order('rank_from', { ascending: true });
    if (error) throw error;
    return NextResponse.json({ tiers: data || [] });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const body = await request.json();
    const rankFrom = Number(body.rank_from);
    const rankTo = Number(body.rank_to);
    const rewardKobo = Number(body.reward_kobo);
    if (!Number.isInteger(rankFrom) || !Number.isInteger(rankTo) || rankFrom < 1 || rankTo < rankFrom) {
      return NextResponse.json({ error: 'rank_from and rank_to must be positive integers with rank_to >= rank_from' }, { status: 400 });
    }
    if (!Number.isInteger(rewardKobo) || rewardKobo <= 0) {
      return NextResponse.json({ error: 'reward_kobo must be a positive integer (kobo)' }, { status: 400 });
    }
    const { data, error } = await auth.supabase
      .from('loop_prize_tiers')
      .insert({ loop_season_id: id, rank_from: rankFrom, rank_to: rankTo, reward_kobo: rewardKobo })
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ tier: data }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
