import { NextResponse } from 'next/server';
import { requireAdmin } from '@/utils/supabase/admin-auth';
import { createAdminClient } from '@/utils/supabase/admin';

// Manual off-platform transfer recording (matching existing accommodation payout pattern).
// The `.eq('status', 'pending_payout')` guard makes it impossible to pay a held/fraud/voided entry.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const body = await request.json();
    const paymentReference = String(body.payment_reference || '').trim();
    const notes = body.notes ? String(body.notes).trim() : null;
    if (!paymentReference) {
      return NextResponse.json({ error: 'payment_reference is required' }, { status: 400 });
    }
    const { user } = auth;
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('reward_ledger_entries')
      .update({
        status: 'paid',
        payment_reference: paymentReference,
        notes,
        paid_at: new Date().toISOString(),
        recorded_by: user.id,
      })
      .eq('id', id)
      .eq('status', 'pending_payout')
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: 'Entry not payable (held, already paid, or voided)' }, { status: 409 });
    }
    return NextResponse.json({ entry: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
