import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { ReferralsDashboard } from '@/components/referrals/referrals-dashboard';

export const metadata = { title: 'Referrals' };

export default async function ReferralsPage() {
  const supabase = createClient(await cookies());
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  // Load own referral codes (standard code used for the referral loop).
  const { data: codes } = await supabase
    .from('referral_codes')
    .select('code,code_type,status,ambassador_campaign_id')
    .eq('owner_user_id', user.id)
    .order('created_at', { ascending: true });

  // Historical ambassador record (ambassador program is currently dormant).
  const { data: ambassador } = await supabase
    .from('ambassadors')
    .select('id,status,demoted_at,ambassador_campaign_id,reward_cap_kobo,cumulative_reward_kobo,cumulative_transaction_reward_kobo,ambassador_campaigns(name,status,starts_at,ends_at)')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return <ReferralsDashboard initialAmbassador={ambassador} initialCodes={codes || []} />;
}
