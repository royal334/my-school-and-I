import { NextResponse } from 'next/server';
import { requireAdmin } from '@/utils/supabase/admin-auth';

export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { supabase } = auth;
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();
    const status = searchParams.get('status') || '';

    let query = supabase
      .from('referral_codes')
      .select('id, owner_user_id, code, code_type, ambassador_campaign_id, status, created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (status) query = query.eq('status', status);
    if (q) query = query.ilike('code', `%${q}%`);

    const { data: codes, error } = await query;
    if (error) throw error;

    const ownerIds = Array.from(new Set((codes || []).map((c: any) => c.owner_user_id).filter(Boolean)));
    let profilesById = new Map<string, any>();
    if (ownerIds.length) {
      const { data: profiles } = await supabase.from('profiles').select('id, full_name, email').in('id', ownerIds);
      profilesById = new Map((profiles || []).map((p: any) => [p.id, p]));
    }
    const enriched = (codes || []).map((c: any) => ({ ...c, profile: profilesById.get(c.owner_user_id) || null }));
    return NextResponse.json({ codes: enriched });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
