import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/utils/supabase/server';
import { LoopAdmin } from '@/components/referrals/loop-admin';

export const metadata = { title: 'Admin - Referral Loop' };

export default async function AdminReferralsPage() {
  const supabase = createClient(await cookies());
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: role } = await supabase.from('admin_roles').select('role').eq('user_id', user.id).maybeSingle();
  if (!['super_admin', 'admin'].includes(role?.role || '')) redirect('/dashboard');

  const { data: seasons } = await supabase
    .from('referral_loop_seasons')
    .select('*')
    .order('starts_at', { ascending: false });

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4">
      <Link href="/admin">
        <Button variant="ghost" size="sm"><ArrowLeft className="mr-2 h-4 w-4" />Back to Admin</Button>
      </Link>
      <div>
        <h1 className="text-3xl" style={{ fontFamily: 'var(--font-display)' }}>Referral loop</h1>
        <p className="text-muted-foreground">Configure seasons, point values and leaderboard prize tiers.</p>
      </div>
      <LoopAdmin initialSeasons={seasons || []} isSuperAdmin={role?.role === 'super_admin'} />
    </div>
  );
}
