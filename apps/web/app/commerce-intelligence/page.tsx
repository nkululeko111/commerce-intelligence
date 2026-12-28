import { redirect } from 'next/navigation';
import CommerceAssistant from '@/components/commerce-assistant';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export default async function CommercePage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect('/commerce-intelligence/login');
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/commerce-intelligence/login');

  return <CommerceAssistant email={user.email || 'Zar Horizon user'} />;
}
