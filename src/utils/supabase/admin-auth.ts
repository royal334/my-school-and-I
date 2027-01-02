import { createClient } from '@/utils/supabase/server';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export async function requireSuperAdmin() {
  const supabase = createClient(await cookies());
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) } as const;
  const { data } = await supabase
    .from('admin_roles')
    .select('role')
    .eq('user_id', user.id)
    .eq('role', 'super_admin')
    .maybeSingle();
  if (!data) return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) } as const;
  return { supabase, user } as const;
}

export async function requireAdmin() {
  const supabase = createClient(await cookies());
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) } as const;
  const { data } = await supabase
    .from('admin_roles')
    .select('role')
    .eq('user_id', user.id)
    .in('role', ['super_admin', 'admin'])
    .maybeSingle();
  if (!data) return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) } as const;
  return { supabase, user, role: data.role as string } as const;
}
