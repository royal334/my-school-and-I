import { NextResponse } from 'next/server';
import { requireAdmin, requireSuperAdmin } from '@/utils/supabase/admin-auth';

export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { supabase } = auth;
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || '';
    const campaignId = searchParams.get('campaign_id') || '';

    let q = supabase
      .from('ambassadors')
      .select('*, ambassador_campaigns(name,status)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (status) q = q.eq('status', status);
    if (campaignId) q = q.eq('ambassador_campaign_id', campaignId);

    const { data: ambassadors, error } = await q;
    if (error) throw error;

    const userIds = Array.from(new Set((ambassadors || []).map((a: any) => a.user_id).filter(Boolean)));
    let profilesById = new Map<string, any>();
    if (userIds.length) {
      const { data: profiles } = await supabase.from('profiles').select('id,full_name,email,phone_number,faculty,department').in('id', userIds);
      profilesById = new Map((profiles || []).map((p: any) => [p.id, p]));
    }

    const enriched = (ambassadors || []).map((a: any) => ({ ...a, profile: profilesById.get(a.user_id) || null }));
    return NextResponse.json({ ambassadors: enriched });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}

// Super admin: make/approve an ambassador directly by email (for a campaign).
export async function POST(request: Request) {
  try {
    const auth = await requireSuperAdmin();
    if ('error' in auth) return auth.error;
    const { supabase, user } = auth;
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const campaignId = body.campaign_id as string | undefined;
    const rewardCapKobo = Number(body.reward_cap_kobo ?? 100000);
    if (!email) return NextResponse.json({ error: 'email is required' }, { status: 400 });
    if (!Number.isFinite(rewardCapKobo) || rewardCapKobo <= 0) return NextResponse.json({ error: 'reward_cap_kobo must be positive' }, { status: 400 });

    // resolve campaign
    let campaign: any = null;
    if (campaignId) {
      const { data } = await supabase.from('ambassador_campaigns').select('*').eq('id', campaignId).maybeSingle();
      campaign = data;
    } else {
      const now = new Date().toISOString();
      const { data } = await supabase.from('ambassador_campaigns').select('*').eq('status', 'active').lte('starts_at', now).gte('ends_at', now).order('starts_at', { ascending: false }).limit(1).maybeSingle();
      campaign = data;
    }
    if (!campaign) return NextResponse.json({ error: 'No active campaign found (specify campaign_id)' }, { status: 400 });

    // find profile by email
    const { data: profile } = await supabase.from('profiles').select('id, full_name, phone_number, faculty, department, faculty_id, department_id').ilike('email', email).maybeSingle();
    if (!profile) return NextResponse.json({ error: 'No user/profile found for that email' }, { status: 404 });

    const { data: existing } = await supabase.from('ambassadors').select('*').eq('user_id', profile.id).eq('ambassador_campaign_id', campaign.id).maybeSingle();
    if (existing?.demoted_at) {
      return NextResponse.json({ error: 'This ambassador was demoted in this campaign (demotion is one-way). They remain in the referral loop.' }, { status: 409 });
    }

    let ambassador;
    if (existing) {
      const { data, error } = await supabase.from('ambassadors').update({
        status: 'approved',
        reward_cap_kobo: Math.trunc(rewardCapKobo),
        approved_by: user.id,
        approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', existing.id).select('*').single();
      if (error) throw error;
      ambassador = data;
    } else {
      const { data, error } = await supabase.from('ambassadors').insert({
        user_id: profile.id,
        ambassador_campaign_id: campaign.id,
        status: 'approved',
        reward_cap_kobo: Math.trunc(rewardCapKobo),
        faculty: profile.faculty || null,
        department: profile.department || null,
        phone_number: profile.phone_number || null,
        approved_by: user.id,
        approved_at: new Date().toISOString(),
      }).select('*').single();
      if (error) throw error;
      ambassador = data;
    }

    return NextResponse.json({ ambassador }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
