import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/utils/supabase/admin-auth';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireSuperAdmin();
    if ('error' in auth) return auth.error;
    const { id } = await params;
    const body = await request.json();
    const status = String(body.status || '');
    if (!['active', 'inactive'].includes(status)) {
      return NextResponse.json({ error: 'status must be active or inactive' }, { status: 400 });
    }
    const { supabase } = auth;
    const { data, error } = await supabase
      .from('referral_codes')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ code: data });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Failed' }, { status: 500 });
  }
}
