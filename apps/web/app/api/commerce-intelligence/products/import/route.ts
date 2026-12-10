import { NextResponse } from 'next/server';
import {
  parseCsv,
  validateCsvImport,
  type CsvMapping,
  type CsvProductField,
  type CsvProductRow,
} from '@/lib/commerce-intelligence/csv-import';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const csvFields = new Set<CsvProductField>([
  'name',
  'sku',
  'category',
  'description',
  'brand',
  'costPrice',
  'sellingPrice',
  'currency',
  'supplier',
  'productUrl',
  'imageUrl',
  'specifications',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isCsvMapping(value: unknown): value is CsvMapping {
  return (
    isRecord(value) &&
    Object.values(value).every(
      (field) =>
        field === '' || (typeof field === 'string' && csvFields.has(field as CsvProductField)),
    )
  );
}

function normalized(value: string) {
  return value.trim().toLowerCase();
}

function duplicateFor(
  row: CsvProductRow,
  existing: Array<{ id: string; name: string; specifications: unknown }>,
) {
  return existing.find((product) => {
    const specs = isRecord(product.specifications) ? product.specifications : {};
    const existingSku = typeof specs.sku === 'string' ? specs.sku : '';
    return (
      normalized(product.name) === normalized(row.name) ||
      (row.sku && existingSku && normalized(existingSku) === normalized(row.sku))
    );
  });
}

function mappedField(mapping: CsvMapping, field: CsvProductField) {
  return Object.values(mapping).includes(field);
}

function mergeSpecifications(existing: unknown, imported: Record<string, unknown>) {
  return {
    ...(isRecord(existing) ? existing : {}),
    ...imported,
  };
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
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request must contain valid JSON.' }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: 'CSV import input is invalid.' }, { status: 400 });
  }
  const action = body.action;
  const csvText = body.csvText;
  const mapping = body.mapping;
  const duplicateHandling = body.duplicateHandling;
  if (
    (action !== 'preview' && action !== 'import') ||
    typeof csvText !== 'string' ||
    csvText.length > 2_000_000 ||
    !isCsvMapping(mapping) ||
    (duplicateHandling !== 'skip' && duplicateHandling !== 'update')
  ) {
    return NextResponse.json({ error: 'CSV import options are invalid.' }, { status: 400 });
  }

  let parsed;
  let preview;
  try {
    parsed = parseCsv(csvText);
    preview = validateCsvImport(parsed.rows, mapping);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'CSV could not be parsed.' },
      { status: 400 },
    );
  }
  if (preview.validRows.length + preview.invalidRows.length > 500) {
    return NextResponse.json(
      { error: 'CSV imports are limited to 500 data rows.' },
      { status: 400 },
    );
  }

  const { data: existingProducts, error: existingError } = await supabase
    .from('commerce_products')
    .select('id,name,specifications')
    .eq('owner_id', user.id)
    .limit(1000);
  if (existingError) {
    return NextResponse.json({ error: 'Existing products could not be loaded.' }, { status: 503 });
  }
  const existing = existingProducts || [];
  const duplicates = preview.validRows
    .map((row) => ({ row, existing: duplicateFor(row, existing) }))
    .filter(
      (
        item,
      ): item is {
        row: CsvProductRow;
        existing: { id: string; name: string; specifications: unknown };
      } => Boolean(item.existing),
    );
  const duplicateRows = duplicates.map(({ row, existing: existingProduct }) => ({
    rowNumber: row.rowNumber,
    name: row.name,
    existingId: existingProduct.id,
    existingName: existingProduct.name,
  }));

  if (action === 'preview') {
    return NextResponse.json({
      headers: parsed.headers,
      validRows: preview.validRows,
      invalidRows: preview.invalidRows,
      duplicateRows,
      summary: {
        total: preview.validRows.length + preview.invalidRows.length,
        valid: preview.validRows.length,
        invalid: preview.invalidRows.length,
        duplicates: duplicateRows.length,
      },
    });
  }

  let successful = 0;
  let skipped = 0;
  let failed = 0;
  const errors: Array<{ rowNumber: number; name: string; error: string }> = [];
  for (const row of preview.validRows) {
    const existingProduct = duplicateFor(row, existing);
    if (existingProduct && duplicateHandling === 'skip') {
      skipped += 1;
      continue;
    }
    try {
      const specifications = mergeSpecifications(
        existingProduct?.specifications,
        row.specifications,
      );
      if (existingProduct) {
        const updatePayload: Record<string, unknown> = {
          specifications,
          updated_at: new Date().toISOString(),
        };
        if (mappedField(mapping, 'name')) updatePayload.name = row.name;
        if (mappedField(mapping, 'category') && row.category) updatePayload.category = row.category;
        if (mappedField(mapping, 'description') && row.description)
          updatePayload.description = row.description;
        if (mappedField(mapping, 'costPrice') && row.costPrice !== null)
          updatePayload.acquisition_cost = row.costPrice;
        if (mappedField(mapping, 'sellingPrice') && row.sellingPrice !== null)
          updatePayload.selling_price_zar = row.sellingPrice;
        if (mappedField(mapping, 'currency')) updatePayload.acquisition_currency = row.currency;
        if (mappedField(mapping, 'productUrl') && row.productUrl)
          updatePayload.product_url = row.productUrl;
        if (mappedField(mapping, 'imageUrl') && row.imageUrl) {
          updatePayload.image_url = row.imageUrl;
          updatePayload.image_rights_status = 'unverified';
        }
        const { error } = await supabase
          .from('commerce_products')
          .update(updatePayload)
          .eq('id', existingProduct.id)
          .eq('owner_id', user.id);
        if (error) throw error;
      } else {
        const { data: inserted, error } = await supabase
          .from('commerce_products')
          .insert({
            owner_id: user.id,
            name: row.name,
            description: row.description,
            category: row.category,
            market: 'South Africa',
            product_url: row.productUrl,
            image_url: row.imageUrl,
            selling_price_zar: row.sellingPrice,
            acquisition_cost: row.costPrice,
            acquisition_currency: row.currency,
            specifications,
            variants: [],
            lifecycle_status: 'discovered',
            image_rights_status: 'unverified',
            updated_at: new Date().toISOString(),
          })
          .select('id,name,specifications')
          .single();
        if (error) throw error;
        if (inserted) existing.push(inserted);
      }
      successful += 1;
    } catch (error) {
      failed += 1;
      errors.push({
        rowNumber: row.rowNumber,
        name: row.name,
        error: error instanceof Error ? error.message : 'Record could not be imported.',
      });
    }
  }
  return NextResponse.json({
    successful,
    skipped,
    failed,
    invalid: preview.invalidRows.length,
    errors: [
      ...preview.invalidRows.map((row) => ({
        rowNumber: row.rowNumber,
        name: row.values[Object.keys(row.values)[0]] || '',
        error: row.errors.join(' '),
      })),
      ...errors,
    ],
  });
}
