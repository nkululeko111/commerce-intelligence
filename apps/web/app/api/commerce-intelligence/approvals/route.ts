import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase)
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const form = await request.formData();
  const id = String(form.get('id') ?? '');
  const decision = String(form.get('decision') ?? '');
  const notes = String(form.get('notes') ?? '').trim() || null;
  if (!id || !['approved', 'rejected'].includes(decision)) {
    return NextResponse.json({ error: 'Invalid approval decision.' }, { status: 400 });
  }

  const { error } = await supabase
    .from('commerce_approval_requests')
    .update({
      status: decision,
      decision_notes: notes,
      decided_by: user.id,
      decided_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.redirect(new URL('/commerce-intelligence/approvals', request.url));
}
