import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';

// Ambassador program is currently dormant; the referral loop is the active system.
const AMBASSADOR_PROGRAM_DORMANT = true;

export async function POST(request: Request) {
  try {
    const supabase = createClient(await cookies());
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (AMBASSADOR_PROGRAM_DORMANT) {
      return NextResponse.json(
        { error: 'The ambassador program is currently not active. Please use the referral loop instead.' },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const campaignId = body.campaign_id as string | undefined;
    const admin = createAdminClient();

    // resolve campaign (explicit or current active)
    let campaign: any = null;
    if (campaignId) {
      const { data } = await admin.from('ambassador_campaigns').select('*').eq('id', campaignId).maybeSingle();
      campaign = data;
    } else {
      const now = new Date().toISOString();
      const { data } = await admin
        .from('ambassador_campaigns')
        .select('*')
        .eq('status', 'active')
        .lte('starts_at', now)
        .gte('ends_at', now)
        .order('starts_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      campaign = data;
    }
    if (!campaign) return NextResponse.json({ error: 'No active ambassador campaign' }, { status: 400 });
    if (campaign.status !== 'active') return NextResponse.json({ error: 'Campaign is not active' }, { status: 400 });

    // pull profile details for context
    const { data: profile } = await admin.from('profiles').select('full_name, phone_number, faculty, department, faculty_id, department_id').eq('id', user.id).maybeSingle();

    // if already exists for this campaign, return it
    const { data: existing } = await admin.from('ambassadors').select('*').eq('user_id', user.id).eq('ambassador_campaign_id', campaign.id).maybeSingle();
    if (existing) return NextResponse.json({ ambassador: existing, alreadyApplied: true });

    // resolve faculty/department names if profile stores ids
    let facultyName = body.faculty ?? profile?.faculty ?? null;
    let departmentName = body.department ?? profile?.department ?? null;
    if ((!facultyName || !departmentName) && (profile?.faculty_id || profile?.department_id)) {
      const [facRes, deptRes] = await Promise.all([
        profile?.faculty_id ? admin.from('faculties').select('name').eq('id', profile.faculty_id).maybeSingle() : Promise.resolve({ data: null as any }),
        profile?.department_id ? admin.from('departments').select('name').eq('id', profile.department_id).maybeSingle() : Promise.resolve({ data: null as any }),
      ]);
      facultyName = facultyName || facRes.data?.name || null;
      departmentName = departmentName || deptRes.data?.name || null;
    }

    const { data, error } = await admin
      .from('ambassadors')
      .insert({
        user_id: user.id,
        ambassador_campaign_id: campaign.id,
        status: 'pending',
        // placeholder; super admin sets real cap on approval (cap is required by schema)
        reward_cap_kobo: 100000,
        faculty: facultyName,
        department: departmentName,
        phone_number: body.phone_number ?? profile?.phone_number ?? null,
      })
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ ambassador: data, created: true }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
