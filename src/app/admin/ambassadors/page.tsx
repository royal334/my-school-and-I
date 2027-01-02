import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { AmbassadorsAdmin } from '@/components/referrals/ambassadors-admin';

export const metadata = { title: 'Admin - Ambassador Campaigns' };

export default async function AdminAmbassadorsPage() {
  const supabase = createClient(await cookies());
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: role } = await supabase.from('admin_roles').select('role').eq('user_id', user.id).eq('role', 'super_admin').maybeSingle();
  if (!role) redirect('/dashboard');

  const [{ data: campaigns }, { data: ambassadors }] = await Promise.all([
    supabase.from('ambassador_campaigns').select('*').order('created_at', { ascending: false }),
    supabase.from('ambassadors').select('*, ambassador_campaigns(name)').order('created_at', { ascending: false }).limit(200),
  ]);

  const userIds = Array.from(new Set((ambassadors || []).map((a: any) => a.user_id).filter(Boolean)));
  let profilesById = new Map<string, any>();
  if (userIds.length) {
    const { data: profiles } = await supabase.from('profiles').select('id,full_name,email,phone_number').in('id', userIds);
    profilesById = new Map((profiles || []).map((p: any) => [p.id, p]));
  }
  const enriched = (ambassadors || []).map((a: any) => ({ ...a, profile: profilesById.get(a.user_id) || null }));

  return (
    <div className="space-y-0">
      <div className="mx-4 mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        Ambassador program is currently <span className="font-semibold">dormant</span>. The referral loop is the active system. This page is kept for historical/admin reference.
      </div>
      <AmbassadorsAdmin initialCampaigns={campaigns || []} initialAmbassadors={enriched} />
    </div>
  );
}
