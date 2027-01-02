import { NextResponse } from 'next/server';
import { requireAdmin } from '@/utils/supabase/admin-auth';

export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { supabase } = auth;
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || '';
    const source = searchParams.get('source_system') || '';
    let q = supabase.from('reward_ledger_entries').select('*').order('created_at', { ascending: false }).limit(200);
    if (status) q = q.eq('status', status);
    if (source) q = q.eq('source_system', source);
    const { data, error } = await q;
    if (error) throw error;

    const userIds = Array.from(new Set((data || []).map((r: any) => r.user_id).filter(Boolean)));
    let profilesById = new Map<string, any>();
    if (userIds.length) {
      const { data: profiles } = await supabase.from('profiles').select('id,full_name,email').in('id', userIds);
      profilesById = new Map((profiles || []).map((p: any) => [p.id, p]));
    }
    const rewards = (data || []).map((r: any) => ({ ...r, profile: profilesById.get(r.user_id) || null }));
    return NextResponse.json({ rewards });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
