import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/utils/supabase/admin-auth';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const body = await request.json();
    const action = String(body.action || '');
    const { supabase, user } = auth;

    if (action === 'mark_paid') {
      const paymentReference = String(body.payment_reference || '').trim();
      if (!paymentReference) return NextResponse.json({ error: 'payment_reference is required' }, { status: 400 });
      const { data, error } = await supabase
        .from('reward_ledger_entries')
        .update({ status: 'paid', payment_reference: paymentReference, paid_at: new Date().toISOString(), recorded_by: user.id, updated_at: new Date().toISOString() })
        .eq('id', id)
        .in('status', ['pending_payout', 'approved'])
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ reward: data });
    }

    if (action === 'approve') {
      const { data, error } = await supabase
        .from('reward_ledger_entries')
        .update({ status: 'approved', recorded_by: user.id, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('status', 'pending_payout')
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ reward: data });
    }

    if (action === 'void') {
      const { data, error } = await supabase
        .from('reward_ledger_entries')
        .update({ status: 'voided', recorded_by: user.id, updated_at: new Date().toISOString(), notes: body.notes ?? null })
        .eq('id', id)
        .neq('status', 'paid')
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ reward: data });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
