import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/utils/supabase/server';
import { PayoutOps } from '@/components/referrals/payout-ops';

export const metadata = { title: 'Admin - Referral Reward Payouts' };

export default async function AdminReferralPayoutsPage() {
  const supabase = createClient(await cookies());
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: role } = await supabase.from('admin_roles').select('role').eq('user_id', user.id).maybeSingle();
  if (!['super_admin', 'admin'].includes(role?.role || '')) redirect('/dashboard');

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4">
      <Link href="/admin">
        <Button variant="ghost" size="sm"><ArrowLeft className="mr-2 h-4 w-4" />Back to Admin</Button>
      </Link>
      <div>
        <h1 className="text-3xl" style={{ fontFamily: 'var(--font-display)' }}>Referral reward payouts</h1>
        <p className="text-muted-foreground">Unified payout queue for ambassador cash rewards and loop prizes. Manual off-platform transfers are recorded here.</p>
      </div>
      <PayoutOps />
    </div>
  );
}
