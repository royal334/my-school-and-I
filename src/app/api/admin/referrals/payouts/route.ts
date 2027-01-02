import { NextResponse } from 'next/server';
import { requireAdmin } from '@/utils/supabase/admin-auth';
import { createAdminClient } from '@/utils/supabase/admin';

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Payout list/export ALWAYS reads the payable_reward_entries view, which
// structurally excludes held_fraud_review / voided / paid rows.
export async function GET(request: Request) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const admin = createAdminClient();
    const { searchParams } = new URL(request.url);
    const source = searchParams.get('source_system') || '';
    const format = searchParams.get('format') || 'json';

    let q = admin
      .from('payable_reward_entries')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000);
    if (source) q = q.eq('source_system', source);
    const { data: entries, error } = await q;
    if (error) throw error;

    const userIds = Array.from(new Set((entries ?? []).map((e: any) => e.user_id).filter(Boolean)));
    const profilesById = new Map<string, any>();
    if (userIds.length) {
      for (let i = 0; i < userIds.length; i += 200) {
        const { data: profiles, error: profilesError } = await admin
          .from('profiles')
          .select('id, full_name, email, phone_number')
          .in('id', userIds.slice(i, i + 200));
        if (profilesError) throw profilesError;
        for (const p of (profiles ?? []) as any[]) profilesById.set(p.id, p);
      }
    }
    const rows = (entries ?? []).map((e: any) => ({
      ...e,
      profile: profilesById.get(e.user_id) || null,
    }));

    if (format === 'csv') {
      const header = ['id', 'user_id', 'full_name', 'email', 'source_system', 'amount_kobo', 'action_type', 'created_at', 'payment_reference', 'notes'];
      const lines = [header.join(',')];
      for (const r of rows) {
        lines.push(header.map((h) => csvCell(
          h === 'full_name' ? r.profile?.full_name :
          h === 'email' ? r.profile?.email : r[h]
        )).join(','));
      }
      return new NextResponse(lines.join('\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="referral-payouts.csv"',
        },
      });
    }

    return NextResponse.json({ entries: rows });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
