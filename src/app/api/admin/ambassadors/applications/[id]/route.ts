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
    const { data: amb, error: ambErr } = await supabase.from('ambassadors').select('*').eq('id', id).maybeSingle();
    if (ambErr) throw ambErr;
    if (!amb) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    if (action === 'approve') {
      const rewardCapKobo = Number(body.reward_cap_kobo);
      if (!Number.isFinite(rewardCapKobo) || rewardCapKobo <= 0) {
        return NextResponse.json({ error: 'reward_cap_kobo (positive kobo) is required' }, { status: 400 });
      }
      const { data, error } = await supabase
        .from('ambassadors')
        .update({
          status: 'approved',
          reward_cap_kobo: Math.trunc(rewardCapKobo),
          approved_by: user.id,
          approved_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ ambassador: data });
    }

    if (action === 'suspend' || action === 'deactivate') {
      const status = action === 'suspend' ? 'suspended' : 'deactivated';
      const { data, error } = await supabase.from('ambassadors').update({ status, updated_at: new Date().toISOString() }).eq('id', id).select('*').single();
      if (error) throw error;
      return NextResponse.json({ ambassador: data });
    }

    if (action === 'reactivate') {
      if (amb.demoted_at) {
        return NextResponse.json({ error: 'Demoted ambassadors cannot be reactivated (demotion is one-way). They remain in the referral loop.' }, { status: 409 });
      }
      const rewardCapKobo = body.reward_cap_kobo != null ? Number(body.reward_cap_kobo) : Number(amb.reward_cap_kobo);
      if (!Number.isFinite(rewardCapKobo) || rewardCapKobo <= 0) {
        return NextResponse.json({ error: 'A positive reward_cap_kobo is required' }, { status: 400 });
      }
      const { data, error } = await supabase
        .from('ambassadors')
        .update({
          status: 'approved',
          reward_cap_kobo: Math.trunc(rewardCapKobo),
          approved_by: amb.approved_by ?? user.id,
          approved_at: amb.approved_at ?? new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ ambassador: data });
    }

    if (action === 'demote') {
      // demotion is one-way and routes future activity to loop; DB function is source of truth.
      const { error } = await supabase.rpc('demote_ambassador', { p_ambassador_id: id });
      if (error) throw error;
      const { data } = await supabase.from('ambassadors').select('*').eq('id', id).maybeSingle();
      return NextResponse.json({ ambassador: data, demoted: true });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
