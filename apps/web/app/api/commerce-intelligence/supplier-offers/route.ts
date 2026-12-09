import { NextResponse } from 'next/server';
import { isMissingSchemaColumn } from '@/lib/commerce-schema';
import { createServerSupabaseClient } from '@/lib/supabase/server';

function textValue(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function validMoney(value: string) {
  return /^\d{1,12}(?:\.\d{1,2})?$/.test(value);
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

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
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
    .from('commerce_supplier_offers')
    .select('shipping_cost,quote_valid_until,payment_terms,notes', { head: true })
    .limit(0);
  if (schemaError) {
    return NextResponse.json(
      {
        error: isMissingSchemaColumn(schemaError)
          ? 'Apply the commerce catalogue foundation migration before recording supplier quotes.'
          : 'Could not verify the supplier quote schema. No changes were saved.',
      },
      { status: isMissingSchemaColumn(schemaError) ? 409 : 503 },
    );
  }

  const form = await request.formData();
  const supplierId = textValue(form, 'supplier_id');
  const productId = textValue(form, 'product_id');
  const currency = (textValue(form, 'currency') || 'ZAR').toUpperCase();
  const unitPriceText = textValue(form, 'unit_price');
  const shippingCostText = textValue(form, 'shipping_cost');
  const minimumOrderQuantityText = textValue(form, 'minimum_order_quantity');
  const leadTimeDaysText = textValue(form, 'lead_time_days');
  const quoteValidUntil = textValue(form, 'quote_valid_until');
  const paymentTerms = textValue(form, 'payment_terms');
  const sourceUrl = textValue(form, 'source_url');
  const notes = textValue(form, 'notes');
  const unitPrice = Number(unitPriceText);
  const shippingCost = shippingCostText ? Number(shippingCostText) : null;
  const minimumOrderQuantity = minimumOrderQuantityText ? Number(minimumOrderQuantityText) : null;
  const leadTimeDays = leadTimeDaysText ? Number(leadTimeDaysText) : null;

  if (
    !supplierId ||
    !productId ||
    !Number.isFinite(unitPrice) ||
    unitPrice < 0 ||
    !validMoney(unitPriceText) ||
    (shippingCost !== null && (!Number.isFinite(shippingCost) || shippingCost < 0)) ||
    (shippingCostText !== '' && !validMoney(shippingCostText)) ||
    (minimumOrderQuantity !== null &&
      (!Number.isSafeInteger(minimumOrderQuantity) ||
        minimumOrderQuantity < 1 ||
        minimumOrderQuantity > 2147483647)) ||
    (leadTimeDays !== null &&
      (!Number.isSafeInteger(leadTimeDays) || leadTimeDays < 0 || leadTimeDays > 2147483647)) ||
    !/^[A-Z]{3}$/.test(currency) ||
    paymentTerms.length > 1000 ||
    sourceUrl.length > 2000 ||
    notes.length > 4000 ||
    !isHttpUrl(sourceUrl) ||
    (quoteValidUntil !== '' && !isValidDate(quoteValidUntil))
  ) {
    return NextResponse.json({ error: 'Supplier quote fields are invalid.' }, { status: 400 });
  }

  const [{ data: supplier }, { data: product }] = await Promise.all([
    supabase.from('commerce_suppliers').select('id').eq('id', supplierId).maybeSingle(),
    supabase.from('commerce_products').select('id').eq('id', productId).maybeSingle(),
  ]);
  if (!supplier || !product) {
    return NextResponse.json(
      { error: 'Select a supplier and product that belong to your account.' },
      { status: 404 },
    );
  }

  const { error } = await supabase.from('commerce_supplier_offers').insert({
    owner_id: user.id,
    supplier_id: supplierId,
    product_id: productId,
    currency,
    unit_price: unitPrice,
    shipping_cost: shippingCost,
    minimum_order_quantity: minimumOrderQuantity,
    lead_time_days: leadTimeDays,
    quote_valid_until: quoteValidUntil || null,
    payment_terms: paymentTerms || null,
    source_url: sourceUrl || null,
    verification_status: 'unverified',
    notes: notes || null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.redirect(
    new URL('/commerce-intelligence/suppliers?saved=quote', request.url),
    303,
  );
}
