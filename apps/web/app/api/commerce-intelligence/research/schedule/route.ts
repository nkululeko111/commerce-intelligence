import { NextResponse } from 'next/server';
import { getNextWeeklyRun } from '@/lib/commerce-intelligence/scheduling';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function isMissingScheduleSchema(error: { code?: string; message?: string }) {
  return (
    error.code === '42P01' ||
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    error.code === 'PGRST205' ||
    /relation .*commerce_research_schedules.* does not exist|column .* does not exist/i.test(
      error.message || '',
    )
  );
}

function textValue(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase)
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const form = await request.formData();
  const enabledInput = textValue(form, 'enabled');
  if (enabledInput !== 'true' && enabledInput !== 'false') {
    return NextResponse.json({ error: 'Schedule enabled state is invalid.' }, { status: 400 });
  }
  const enabled = enabledInput === 'true';
  const timezone = textValue(form, 'timezone') || 'Africa/Johannesburg';
  const weeklyDay = Number(textValue(form, 'weekly_day') || '0');
  const weeklyTime = textValue(form, 'weekly_time') || '06:00';
  let nextRunAt: string | null = null;
  try {
    nextRunAt = enabled
      ? getNextWeeklyRun(new Date(), weeklyDay, weeklyTime, timezone).toISOString()
      : null;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Schedule settings are invalid.' },
      { status: 400 },
    );
  }

  const { error } = await supabase.from('commerce_research_schedules').upsert(
    {
      owner_id: user.id,
      enabled,
      timezone,
      weekly_day: weeklyDay,
      weekly_time: weeklyTime,
      next_run_at: nextRunAt,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'owner_id' },
  );
  if (error) {
    return NextResponse.json(
      {
        error: isMissingScheduleSchema(error)
          ? 'Apply the commerce research engine migration before configuring the schedule.'
          : 'Weekly research schedule could not be saved.',
      },
      { status: isMissingScheduleSchema(error) ? 409 : 503 },
    );
  }
  return NextResponse.redirect(
    new URL('/commerce-intelligence/research?schedule=saved', request.url),
    303,
  );
}
