import { NextResponse } from 'next/server';
import { requireAdmin } from '@/utils/supabase/admin-auth';

export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { supabase } = auth;
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || 'open';

    let q = supabase
      .from('fraud_flags')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (status !== 'all') q = q.eq('status', status);
    const { data: flags, error } = await q;
    if (error) throw error;

    const referralIds = Array.from(new Set((flags ?? []).map((f: any) => f.referral_id).filter(Boolean)));
    const ledgerByReferralId = new Map<string, any[]>();
    if (referralIds.length) {
      const { data: ledgerEntries, error: ledgerError } = await supabase
        .from('reward_ledger_entries')
        .select('id, referral_id, amount_kobo, status, source_system')
        .in('referral_id', referralIds);
      if (ledgerError) throw ledgerError;
      for (const entry of (ledgerEntries ?? []) as any[]) {
        const arr = ledgerByReferralId.get(entry.referral_id) ?? [];
        arr.push({
          id: entry.id,
          amount_kobo: entry.amount_kobo,
          status: entry.status,
          source_system: entry.source_system,
        });
        ledgerByReferralId.set(entry.referral_id, arr);
      }
    }
    const referralsById = new Map<string, any>();
    if (referralIds.length) {
      const { data: referrals, error: referralsError } = await supabase
        .from('referrals')
        .select('id, referrer_user_id, referee_user_id, code_type, status, attributed_at')
        .in('id', referralIds);
      if (referralsError) throw referralsError;
      for (const r of (referrals ?? []) as any[]) referralsById.set(r.id, r);
    }

    const userIds = Array.from(new Set((flags ?? []).flatMap((f: any) => {
      const referral = referralsById.get(f.referral_id);
      return [referral?.referrer_user_id, referral?.referee_user_id];
    }).filter(Boolean)));
    const profilesById = new Map<string, any>();
    if (userIds.length) {
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, full_name, email, phone_number, created_at')
        .in('id', userIds);
      if (profilesError) throw profilesError;
      for (const p of (profiles ?? []) as any[]) profilesById.set(p.id, p);
    }

    const enriched = (flags ?? []).map((f: any) => {
      const referral = referralsById.get(f.referral_id) || null;
      return {
        ...f,
        referrals: referral,
        referrer: profilesById.get(referral?.referrer_user_id) || null,
        referee: profilesById.get(referral?.referee_user_id) || null,
        reward_ledger_entries: ledgerByReferralId.get(f.referral_id) || [],
      };
    });
    return NextResponse.json({ flags: enriched });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}

// Manual admin flag: auto-blocks the referral and holds its payable ledger entries.
export async function POST(request: Request) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { supabase } = auth;
    const body = await request.json();
    const referralId = String(body.referral_id || '').trim();
    const detail = body.detail && typeof body.detail === 'object' ? body.detail : { reason: String(body.reason || 'Manual admin review') };
    if (!referralId) return NextResponse.json({ error: 'referral_id is required' }, { status: 400 });
    const { data: referral } = await supabase.from('referrals').select('id, status').eq('id', referralId).maybeSingle();
    if (!referral) return NextResponse.json({ error: 'Referral not found' }, { status: 404 });
    if (referral.status === 'flagged' || referral.status === 'rejected') {
      return NextResponse.json({ error: 'Referral is already flagged or rejected' }, { status: 409 });
    }
    const { data, error } = await supabase
      .from('fraud_flags')
      .insert({ referral_id: referralId, signal_type: 'manual_admin_flag', detail, status: 'open' })
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ flag: data }, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
