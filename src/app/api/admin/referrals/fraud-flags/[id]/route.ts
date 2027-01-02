import { NextResponse } from 'next/server';
import { requireAdmin } from '@/utils/supabase/admin-auth';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const body = await request.json();
    const status = String(body.status || '');
    if (!['confirmed', 'dismissed'].includes(status)) {
      return NextResponse.json({ error: 'status must be confirmed or dismissed' }, { status: 400 });
    }
    const { supabase, user } = auth;
    const { data: existing } = await supabase.from('fraud_flags').select('status').eq('id', id).maybeSingle();
    if (!existing) return NextResponse.json({ error: 'Flag not found' }, { status: 404 });
    if (existing.status !== 'open') {
      return NextResponse.json({ error: 'Only open flags can be reviewed' }, { status: 409 });
    }
    const { data, error } = await supabase
      .from('fraud_flags')
      .update({ status, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ flag: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
