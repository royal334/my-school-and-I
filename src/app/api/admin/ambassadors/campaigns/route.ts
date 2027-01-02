import { NextResponse } from 'next/server';
import { requireSuperAdmin, requireAdmin } from '@/utils/supabase/admin-auth';

export async function GET() {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { supabase } = auth;
    const { data, error } = await supabase
      .from('ambassador_campaigns')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return NextResponse.json({ campaigns: data || [] });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireSuperAdmin();
    if ('error' in auth) return auth.error;
    const { supabase, user } = auth;
    const body = await request.json();
    const payload = {
      name: String(body.name || '').trim(),
      starts_at: body.starts_at,
      ends_at: body.ends_at,
      status: body.status || 'draft',
      tier1_max_referrals: Number(body.tier1_max_referrals ?? 50),
      tier1_reward_kobo: Number(body.tier1_reward_kobo ?? 5000),
      tier2_max_referrals: Number(body.tier2_max_referrals ?? 100),
      tier2_reward_kobo: Number(body.tier2_reward_kobo ?? 3000),
      tier3_reward_kobo: Number(body.tier3_reward_kobo ?? 1000),
      vendor_reward_kobo: Number(body.vendor_reward_kobo ?? 10000),
      listing_reward_kobo: Number(body.listing_reward_kobo ?? 10000),
      accommodation_reward_kobo: Number(body.accommodation_reward_kobo ?? 20000),
      transaction_reward_kobo: Number(body.transaction_reward_kobo ?? 200000),
      created_by: user.id,
    };
    if (!payload.name || !payload.starts_at || !payload.ends_at) {
      return NextResponse.json({ error: 'name, starts_at, ends_at are required' }, { status: 400 });
    }
    const { data, error } = await supabase.from('ambassador_campaigns').insert(payload).select('*').single();
    if (error) throw error;
    return NextResponse.json({ campaign: data }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
