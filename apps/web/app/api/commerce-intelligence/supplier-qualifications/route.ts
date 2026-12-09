import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function isMissingFunction(error: { code?: string; message?: string }) {
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    /could not find the function|function .* does not exist/i.test(error.message || '')
  );
}

function textValue(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function validHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      url.hostname.length > 0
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

  const form = await request.formData();
  const supplierId = textValue(form, 'supplierId');
  const sourceUrl = textValue(form, 'sourceUrl');
  const note = textValue(form, 'note');
  if (
    !supplierId ||
    sourceUrl.length > 2000 ||
    !validHttpUrl(sourceUrl) ||
    note.length < 1 ||
    note.length > 1000
  ) {
    return NextResponse.json(
      { error: 'Supplier qualification details are invalid.' },
      { status: 400 },
    );
  }

  const { data: supplier, error: supplierError } = await supabase
    .from('commerce_suppliers')
    .select('id')
    .eq('id', supplierId)
    .eq('owner_id', user.id)
    .maybeSingle();
  if (supplierError)
    return NextResponse.json({ error: 'Supplier could not be loaded.' }, { status: 503 });
  if (!supplier) return NextResponse.json({ error: 'Supplier not found.' }, { status: 404 });

  const { data: result, error } = await supabase.rpc('record_commerce_supplier_qualification', {
    p_supplier_id: supplierId,
    p_source_url: sourceUrl,
    p_identity_confirmed: form.get('identityConfirmed') === 'on',
    p_contact_confirmed: form.get('contactConfirmed') === 'on',
    p_product_capability_confirmed: form.get('productCapabilityConfirmed') === 'on',
    p_certifications_reviewed: form.get('certificationsReviewed') === 'on',
    p_payment_terms_reviewed: form.get('paymentTermsReviewed') === 'on',
    p_note: note,
  });
  if (error) {
    return NextResponse.json(
      {
        error: isMissingFunction(error)
          ? 'Apply migration 20261210002000_commerce_public_pages_and_pricing.sql before qualifying suppliers.'
          : 'Supplier qualification could not be saved.',
      },
      { status: isMissingFunction(error) ? 409 : 400 },
    );
  }

  const redirectUrl = new URL('/commerce-intelligence/suppliers', request.url);
  redirectUrl.searchParams.set(
    'qualification',
    result === 'qualified' ? 'qualified' : 'review_required',
  );
  return NextResponse.redirect(redirectUrl, 303);
}
