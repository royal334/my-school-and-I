import { NextResponse } from 'next/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { detectFraudSignals } from '@/utils/referrals/fraud-detection';

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createAdminClient();
    const candidates = await detectFraudSignals(supabase);
    if (candidates.length === 0) return NextResponse.json({ success: true, created_flags: 0 });

    const { data: existing, error: existingError } = await supabase
      .from('fraud_flags')
      .select('referral_id, signal_type')
      .in('status', ['open', 'confirmed']);
    if (existingError) throw existingError;
    const seen = new Set((existing ?? []).map((f: any) => `${f.referral_id}:${f.signal_type}`));

    const toInsert = candidates
      .filter((c) => !seen.has(`${c.referral_id}:${c.signal_type}`))
      .map((c) => ({ referral_id: c.referral_id, signal_type: c.signal_type, detail: c.detail, status: 'open' }));

    if (toInsert.length === 0) return NextResponse.json({ success: true, created_flags: 0, candidates: candidates.length });

    const { error } = await supabase.from('fraud_flags').insert(toInsert);
    if (error) throw error;

    return NextResponse.json({ success: true, candidates: candidates.length, created_flags: toInsert.length });
  } catch (error) {
    console.error('Referral fraud scan failed:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Fraud scan failed' }, { status: 500 });
  }
}
