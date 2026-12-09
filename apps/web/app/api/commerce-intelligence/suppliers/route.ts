import { NextResponse } from 'next/server';
import { isMissingSchemaColumn } from '@/lib/commerce-schema';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const verificationStatuses = new Set(['unverified', 'verified', 'review_required']);

function textValue(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function splitList(value: string) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function isHttpUrl(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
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

  const { error: schemaError } = await supabase
    .from('commerce_suppliers')
    .select(
      'contact_person,email,telephone,product_categories,payment_terms,certifications,notes',
      { head: true },
    )
    .limit(0);
  if (schemaError) {
    return NextResponse.json(
      {
        error: isMissingSchemaColumn(schemaError)
          ? 'Apply the commerce catalogue foundation migration before managing supplier records.'
          : 'Could not verify the supplier schema. No changes were saved.',
      },
      { status: isMissingSchemaColumn(schemaError) ? 409 : 503 },
    );
  }

  const form = await request.formData();
  const id = textValue(form, 'id');
  const name = textValue(form, 'name');
  const website = textValue(form, 'website');
  const email = textValue(form, 'email');
  const country = textValue(form, 'country');
  const contact = textValue(form, 'contact');
  const contactPerson = textValue(form, 'contact_person');
  const telephone = textValue(form, 'telephone');
  const paymentTerms = textValue(form, 'payment_terms');
  const certificationsInput = textValue(form, 'certifications');
  const productCategoriesInput = textValue(form, 'product_categories');
  const notes = textValue(form, 'notes');
  const productCategories = splitList(productCategoriesInput);
  const certifications = splitList(certificationsInput);
  const verificationStatus = textValue(form, 'reliability_status') || 'unverified';

  if (
    !name ||
    name.length > 240 ||
    country.length > 120 ||
    website.length > 2000 ||
    email.length > 320 ||
    contact.length > 500 ||
    contactPerson.length > 240 ||
    telephone.length > 80 ||
    paymentTerms.length > 1000 ||
    certificationsInput.length > 2000 ||
    productCategoriesInput.length > 2000 ||
    notes.length > 4000 ||
    productCategories.length > 30 ||
    certifications.length > 30 ||
    productCategories.some((item) => item.length > 120) ||
    certifications.some((item) => item.length > 160) ||
    !isHttpUrl(website) ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    !verificationStatuses.has(verificationStatus)
  ) {
    return NextResponse.json(
      { error: 'One or more supplier fields are invalid.' },
      { status: 400 },
    );
  }

  const payload = {
    name,
    country: country || null,
    website: website || null,
    contact: contact || null,
    contact_person: contactPerson || null,
    email: email || null,
    telephone: telephone || null,
    product_categories: productCategories,
    payment_terms: paymentTerms || null,
    certifications,
    notes: notes || null,
    reliability_status: verificationStatus,
  };

  if (id) {
    const { data, error } = await supabase
      .from('commerce_suppliers')
      .update(payload)
      .eq('id', id)
      .eq('owner_id', user.id)
      .select('id')
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (!data) return NextResponse.json({ error: 'Supplier not found.' }, { status: 404 });
    return NextResponse.redirect(
      new URL('/commerce-intelligence/suppliers?saved=1', request.url),
      303,
    );
  }

  const { error } = await supabase.from('commerce_suppliers').insert({
    ...payload,
    owner_id: user.id,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.redirect(
    new URL('/commerce-intelligence/suppliers?saved=1', request.url),
    303,
  );
}
