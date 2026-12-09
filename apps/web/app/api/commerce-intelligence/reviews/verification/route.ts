import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedStatuses = new Set(['unverified', 'verified', 'review_required']);

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isMissingFunction(error: { code?: string; message?: string }) {
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    /could not find the function|function .* does not exist/i.test(error.message || '')
  );
}

function validHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase)
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  let body: unknown;
  const formSubmission = !request.headers.get('content-type')?.includes('application/json');
  try {
    if (formSubmission) {
      const form = await request.formData();
      body = {
        recordType: form.get('recordType'),
        recordId: form.get('recordId'),
        status: form.get('status'),
        note: form.get('note'),
        sourceUrl: form.get('sourceUrl'),
      };
    } else {
      body = await request.json();
    }
  } catch {
    return NextResponse.json({ error: 'Request must contain valid JSON or form data.' }, { status: 400 });
  }
  if (!isRecord(body)) return NextResponse.json({ error: 'Review input is invalid.' }, { status: 400 });

  const { recordType, recordId, status, note, sourceUrl } = body;
  if (
    (recordType !== 'evidence' && recordType !== 'supplier_offer') ||
    typeof recordId !== 'string' ||
    !uuidPattern.test(recordId) ||
    typeof status !== 'string' ||
    !allowedStatuses.has(status) ||
    typeof note !== 'string' ||
    note.trim().length < 1 ||
    note.trim().length > 1000 ||
    (sourceUrl !== undefined && typeof sourceUrl !== 'string') ||
    (recordType === 'supplier_offer' &&
      status === 'verified' &&
      (typeof sourceUrl !== 'string' || !validHttpUrl(sourceUrl.trim())))
  ) {
    return NextResponse.json(
      { error: 'Choose a valid record, verification status, and review note.' },
      { status: 400 },
    );
  }

  const { error } =
    recordType === 'evidence'
      ? await supabase.rpc('review_commerce_research_evidence', {
          p_evidence_id: recordId,
          p_new_status: status,
          p_note: note.trim(),
        })
      : await supabase.rpc('review_commerce_supplier_offer', {
          p_offer_id: recordId,
          p_new_status: status,
          p_note: note.trim(),
          p_source_url: typeof sourceUrl === 'string' ? sourceUrl.trim() : null,
        });
  if (error) {
    return NextResponse.json(
      {
        error: isMissingFunction(error)
          ? 'Apply the commerce decision-engine migration before recording verification reviews.'
          : 'Verification review could not be saved. Check that the source is available and the record belongs to your account.',
      },
      { status: isMissingFunction(error) ? 409 : 400 },
    );
  }

  if (formSubmission) {
    const path =
      recordType === 'evidence'
        ? '/commerce-intelligence/research?review=updated'
        : '/commerce-intelligence/suppliers?review=updated';
    return NextResponse.redirect(new URL(path, request.url), 303);
  }
  return NextResponse.json({ reviewed: true, recordType, recordId, status });
}
