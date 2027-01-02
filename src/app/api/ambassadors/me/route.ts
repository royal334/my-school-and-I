import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';

function maskName(name: string | null | undefined) {
  if (!name) return 'Student';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Student';
  return parts.map((p) => p[0]?.toUpperCase() + '***').join(' ');
}

export async function GET() {
  try {
    const supabase = createClient(await cookies());
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data: ambassador } = await supabase
      .from('ambassadors')
      .select('*, ambassador_campaigns(name,status,starts_at,ends_at)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!ambassador) {
      return NextResponse.json({
        ambassador: null,
        eligible: false,
        program_status: 'dormant',
        message: 'The ambassador program is currently not active. The referral loop is the active system.',
      });
    }

    const isApproved = ambassador.status === 'approved' && !ambassador.demoted_at;

    // own referral codes (safe: RLS allows own)
    const { data: codes } = await supabase
      .from('referral_codes')
      .select('code,code_type,status,ambassador_campaign_id')
      .eq('owner_user_id', user.id)
      .order('created_at', { ascending: true });

    // referee/action detail needs service role because referee_actions/referrals have no owner-select policies
    const admin = createAdminClient();
    const { data: referrals } = await admin
      .from('referrals')
      .select('id, referee_user_id, status, code_type, created_at')
      .eq('referrer_user_id', user.id)
      .eq('ambassador_campaign_id', ambassador.ambassador_campaign_id)
      .order('created_at', { ascending: false })
      .limit(200);

    const refIds = (referrals || []).map((r: any) => r.id);
    const refereeIds = Array.from(new Set((referrals || []).map((r: any) => r.referee_user_id).filter(Boolean)));

    const [{ data: actions }, { data: profiles }, { data: rewards }] = await Promise.all([
      refIds.length ? admin.from('referee_actions').select('referral_id,action_type,reward_calculated,created_at').in('referral_id', refIds) : Promise.resolve({ data: [] as any[] }),
      refereeIds.length ? admin.from('profiles').select('id,full_name').in('id', refereeIds) : Promise.resolve({ data: [] as any[] }),
      admin.from('reward_ledger_entries').select('amount_kobo,status,action_type,created_at').eq('user_id', user.id).eq('source_system', 'ambassador').eq('ambassador_campaign_id', ambassador.ambassador_campaign_id).order('created_at', { ascending: false }).limit(200),
    ]);

    const profileMap = new Map((profiles || []).map((p: any) => [p.id, p.full_name]));
    const actionsByRef = new Map<string, any[]>();
    for (const a of (actions || []) as any[]) {
      const arr = actionsByRef.get(a.referral_id) || [];
      arr.push(a);
      actionsByRef.set(a.referral_id, arr);
    }

    const refereeRows = (referrals || []).map((r: any) => ({
      id: r.id,
      referee: maskName(profileMap.get(r.referee_user_id)),
      status: r.status,
      code_type: r.code_type,
      joined_at: r.created_at,
      actions: (actionsByRef.get(r.id) || []).map((a: any) => a.action_type),
    }));

    const totals = {
      pending_kobo: (rewards || []).filter((r: any) => r.status === 'pending_payout' || r.status === 'approved').reduce((s: number, r: any) => s + Number(r.amount_kobo || 0), 0),
      paid_kobo: (rewards || []).filter((r: any) => r.status === 'paid').reduce((s: number, r: any) => s + Number(r.amount_kobo || 0), 0),
    };

    return NextResponse.json({
      ambassador,
      eligible: isApproved,
      program_status: 'dormant',
      codes: codes || [],
      referees: refereeRows,
      rewards: rewards || [],
      totals,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
