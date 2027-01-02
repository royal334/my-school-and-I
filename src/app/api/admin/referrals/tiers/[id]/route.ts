import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/utils/supabase/admin-auth';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const body = await request.json();
    const payload: Record<string, unknown> = {};
    if (body.rank_from !== undefined) payload.rank_from = Number(body.rank_from);
    if (body.rank_to !== undefined) payload.rank_to = Number(body.rank_to);
    if (body.reward_kobo !== undefined) payload.reward_kobo = Number(body.reward_kobo);
    if (Object.values(payload).some((v) => !Number.isInteger(v) || Number(v) <= 0)) {
      return NextResponse.json({ error: 'rank_from, rank_to and reward_kobo must be positive integers' }, { status: 400 });
    }
    if (payload.rank_to !== undefined && payload.rank_from !== undefined && Number(payload.rank_to) < Number(payload.rank_from)) {
      return NextResponse.json({ error: 'rank_to must be >= rank_from' }, { status: 400 });
    }
    const { data, error } = await auth.supabase
      .from('loop_prize_tiers')
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ tier: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const { error } = await auth.supabase.from('loop_prize_tiers').delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
