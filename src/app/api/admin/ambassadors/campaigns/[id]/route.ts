import { NextResponse } from 'next/server';
import { requireSuperAdmin, requireAdmin } from '@/utils/supabase/admin-auth';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const { supabase } = auth;
    const { data, error } = await supabase.from('ambassador_campaigns').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ campaign: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const body = await request.json();
    const allowed = ['name','starts_at','ends_at','status','tier1_max_referrals','tier1_reward_kobo','tier2_max_referrals','tier2_reward_kobo','tier3_reward_kobo','vendor_reward_kobo','listing_reward_kobo','accommodation_reward_kobo','transaction_reward_kobo'] as const;
    const updates: Record<string, any> = { updated_at: new Date().toISOString() };
    for (const k of allowed) if (k in body) updates[k] = body[k];
    if (typeof updates.name === 'string') updates.name = updates.name.trim();
    const { supabase } = auth;
    const { data, error } = await supabase.from('ambassador_campaigns').update(updates).eq('id', id).select('*').single();
    if (error) throw error;
    return NextResponse.json({ campaign: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
