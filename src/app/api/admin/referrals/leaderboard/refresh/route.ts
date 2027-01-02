import { NextResponse } from 'next/server';
import { requireAdmin } from '@/utils/supabase/admin-auth';
import { createAdminClient } from '@/utils/supabase/admin';

export async function POST() {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { error } = await createAdminClient().rpc('refresh_loop_leaderboard');
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed to refresh leaderboard' }, { status: 500 });
  }
}
