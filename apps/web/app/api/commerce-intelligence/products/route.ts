import { NextResponse } from 'next/server';
import {
  mergeConceptImage,
  mergeListingPackage,
  type ListingPackage,
} from '@/lib/commerce-intelligence/product-package';
import { isMissingSchemaColumn } from '@/lib/commerce-schema';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const lifecycleStatuses = new Set([
  'discovered',
  'research_pending',
  'research_completed',
  'opportunity_scored',
  'viable',
  'not_viable',
  'watchlist',
  'awaiting_approval',
  'sourcing',
  'inventory_received',
  'listing_prepared',
  'published',
  'rejected',
]);

const imageRightsStatuses = new Set(['unverified', 'authorized', 'rejected', 'review_required']);

function textValue(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function parseJsonValue<T>(value: string, fallback: T): T | null {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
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

function lineItems(value: string) {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function commaItems(value: string) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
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
  const action = textValue(form, 'action');
  const productId = textValue(form, 'productId');
  if (action === 'save_listing_package' || action === 'save_concept_image') {
    if (!productId) {
      return NextResponse.json({ error: 'A valid product is required.' }, { status: 400 });
    }
    const { data: product, error: productError } = await supabase
      .from('commerce_products')
      .select('id,specifications')
      .eq('id', productId)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (productError) {
      return NextResponse.json({ error: 'Product package could not be loaded.' }, { status: 503 });
    }
    if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });

    if (action === 'save_listing_package') {
      const suggestedPriceText = textValue(form, 'suggestedPriceZar');
      const suggestedPriceZar = suggestedPriceText ? Number(suggestedPriceText) : null;
      const listingPackage: ListingPackage = {
        title: textValue(form, 'title'),
        description: textValue(form, 'description'),
        keySellingPoints: lineItems(textValue(form, 'keySellingPoints')),
        specifications: textValue(form, 'specifications'),
        keywords: commaItems(textValue(form, 'keywords')),
        category: textValue(form, 'category'),
        suggestedPriceZar,
        intendedUse: textValue(form, 'intendedUse'),
        listingContent: textValue(form, 'listingContent'),
      };
      if (
        !listingPackage.title ||
        !listingPackage.description ||
        !listingPackage.category ||
        listingPackage.title.length > 240 ||
        listingPackage.description.length > 4000 ||
        listingPackage.keySellingPoints.length > 12 ||
        listingPackage.keySellingPoints.some((item) => item.length > 300) ||
        listingPackage.specifications.length > 4000 ||
        listingPackage.keywords.length > 30 ||
        listingPackage.keywords.some((item) => item.length > 100) ||
        listingPackage.category.length > 120 ||
        listingPackage.intendedUse.length > 500 ||
        listingPackage.listingContent.length > 12000 ||
        (suggestedPriceZar !== null &&
          (!Number.isFinite(suggestedPriceZar) || suggestedPriceZar <= 0))
      ) {
        return NextResponse.json({ error: 'Listing package fields are invalid.' }, { status: 400 });
      }
      const specifications = mergeListingPackage(product.specifications, listingPackage);
      const { error } = await supabase
        .from('commerce_products')
        .update({ specifications, updated_at: new Date().toISOString() })
        .eq('id', product.id)
        .eq('owner_id', user.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.redirect(
        new URL(`/commerce-intelligence/products/${product.id}?package=saved`, request.url),
        303,
      );
    }

    const conceptImageUrl = textValue(form, 'conceptImageUrl');
    const conceptImage = {
      url: conceptImageUrl,
      note: textValue(form, 'conceptImageNote'),
      sourceName: textValue(form, 'conceptImageSourceName'),
      sourceUrl: textValue(form, 'conceptImageSourceUrl'),
    };
    if (
      !conceptImage.url ||
      !isHttpUrl(conceptImage.url) ||
      conceptImage.url.length > 2000 ||
      conceptImage.note.length > 1000 ||
      conceptImage.sourceName.length > 240 ||
      conceptImage.sourceUrl.length > 2000 ||
      !isHttpUrl(conceptImage.sourceUrl)
    ) {
      return NextResponse.json({ error: 'Concept image fields are invalid.' }, { status: 400 });
    }
    const specifications = mergeConceptImage(product.specifications, conceptImage);
    const { error } = await supabase
      .from('commerce_products')
      .update({ specifications, updated_at: new Date().toISOString() })
      .eq('id', product.id)
      .eq('owner_id', user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.redirect(
      new URL(`/commerce-intelligence/products/${product.id}?concept=saved`, request.url),
      303,
    );
  }

  const id = textValue(form, 'id');
  const name = textValue(form, 'name');
  if (!name) return NextResponse.json({ error: 'Product name is required.' }, { status: 400 });

  const description = textValue(form, 'description');
  const category = textValue(form, 'category');
  const market = textValue(form, 'market') || 'South Africa';
  const sourceUrl = textValue(form, 'source_url');
  const productUrl = textValue(form, 'product_url');
  const imageUrl = textValue(form, 'image_url');
  const imageSourceUrl = textValue(form, 'image_source_url');
  const imageSourceName = textValue(form, 'image_source_name');
  const targetAudience = textValue(form, 'target_audience');
  const acquisitionCurrency = (textValue(form, 'acquisition_currency') || 'ZAR').toUpperCase();
  const notes = textValue(form, 'notes');
  const sellingPriceInput = textValue(form, 'selling_price_zar');
  const specificationsText = textValue(form, 'specifications');
  const variantsText = textValue(form, 'variants');
  const statusValue = textValue(form, 'lifecycle_status') || 'discovered';
  const imageRightsValue = textValue(form, 'image_rights_status') || 'unverified';
  const specifications = parseJsonValue<Record<string, unknown>>(specificationsText, {});
  const variants = parseJsonValue<unknown[]>(variantsText, []);
  const acquisitionCostInput = textValue(form, 'acquisition_cost');
  const stockInput = textValue(form, 'stock_quantity');
  const acquisitionCost = acquisitionCostInput ? Number(acquisitionCostInput) : null;
  const sellingPrice = sellingPriceInput ? Number(sellingPriceInput) : null;
  const stockQuantity = stockInput ? Number(stockInput) : null;

  if (
    name.length > 240 ||
    description.length > 4000 ||
    category.length > 120 ||
    market.length > 80 ||
    sourceUrl.length > 2000 ||
    productUrl.length > 2000 ||
    imageUrl.length > 2000 ||
    imageSourceUrl.length > 2000 ||
    imageSourceName.length > 240 ||
    targetAudience.length > 500 ||
    notes.length > 4000 ||
    specificationsText.length > 20000 ||
    variantsText.length > 20000 ||
    acquisitionCurrency.length !== 3 ||
    !/^[A-Z]{3}$/.test(acquisitionCurrency)
  ) {
    return NextResponse.json({ error: 'One or more product fields are invalid.' }, { status: 400 });
  }
  if (![sourceUrl, productUrl, imageUrl, imageSourceUrl].every(isHttpUrl)) {
    return NextResponse.json(
      { error: 'Product and image URLs must use HTTP or HTTPS.' },
      { status: 400 },
    );
  }
  if (
    specifications === null ||
    typeof specifications !== 'object' ||
    Array.isArray(specifications) ||
    variants === null ||
    !Array.isArray(variants) ||
    variants.length > 100
  ) {
    return NextResponse.json(
      { error: 'Specifications must be a JSON object and variants must be a JSON array.' },
      { status: 400 },
    );
  }
  if (
    (acquisitionCost !== null && (!Number.isFinite(acquisitionCost) || acquisitionCost < 0)) ||
    (acquisitionCostInput !== '' && !validMoney(acquisitionCostInput)) ||
    (sellingPrice !== null && (!Number.isFinite(sellingPrice) || sellingPrice < 0)) ||
    (sellingPriceInput !== '' && !validMoney(sellingPriceInput)) ||
    (stockQuantity !== null &&
      (!Number.isInteger(stockQuantity) ||
        stockQuantity < 0 ||
        stockQuantity > 2147483647 ||
        !Number.isSafeInteger(stockQuantity)))
  ) {
    return NextResponse.json(
      { error: 'Acquisition cost and stock must be non-negative valid numbers.' },
      { status: 400 },
    );
  }
  if (!lifecycleStatuses.has(statusValue) || !imageRightsStatuses.has(imageRightsValue)) {
    return NextResponse.json(
      { error: 'Product lifecycle or image-rights status is invalid.' },
      { status: 400 },
    );
  }

  const [{ error: schemaError }, { error: imageSchemaError }] = await Promise.all([
    supabase
      .from('commerce_products')
      .select(
        'target_audience,product_url,specifications,variants,acquisition_cost,acquisition_currency,stock_quantity,notes',
        { head: true },
      )
      .limit(0),
    supabase
      .from('commerce_products')
      .select('image_source_url,image_source_name,image_rights_status', { head: true })
      .limit(0),
  ]);
  if (
    (schemaError && !isMissingSchemaColumn(schemaError)) ||
    (imageSchemaError && !isMissingSchemaColumn(imageSchemaError))
  ) {
    return NextResponse.json(
      { error: 'Could not verify the product schema. No changes were saved.' },
      { status: 503 },
    );
  }

  const foundationReady = !schemaError;
  const imageMetadataReady = !imageSchemaError;
  const hasFoundationInput = Boolean(
    productUrl ||
    targetAudience ||
    acquisitionCost !== null ||
    acquisitionCurrency !== 'ZAR' ||
    stockQuantity !== null ||
    notes ||
    Object.keys(specifications).length > 0 ||
    variants.length > 0,
  );
  const hasImageMetadata =
    Boolean(imageSourceUrl || imageSourceName) || imageRightsValue !== 'unverified';
  if (!foundationReady && hasFoundationInput) {
    return NextResponse.json(
      { error: 'Apply the commerce catalogue foundation migration before saving these fields.' },
      { status: 409 },
    );
  }
  if (!imageMetadataReady && hasImageMetadata) {
    return NextResponse.json(
      { error: 'Apply the commerce discovery UI migration before saving image provenance.' },
      { status: 409 },
    );
  }

  const basePayload = {
    name,
    description: description || null,
    category: category || null,
    market,
    source_url: sourceUrl || null,
    image_url: imageUrl || null,
    selling_price_zar: sellingPrice,
    lifecycle_status: statusValue,
    updated_at: new Date().toISOString(),
  };
  const payload = foundationReady
    ? {
        ...basePayload,
        target_audience: targetAudience || null,
        specifications,
        variants,
        acquisition_cost: acquisitionCost,
        acquisition_currency: acquisitionCurrency,
        stock_quantity: stockQuantity,
        notes: notes || null,
        product_url: productUrl || null,
      }
    : basePayload;
  const completePayload = imageMetadataReady
    ? {
        ...payload,
        image_source_url: imageSourceUrl || null,
        image_source_name: imageSourceName || null,
        image_rights_status: imageRightsValue,
      }
    : payload;

  if (id) {
    const { data, error } = await supabase
      .from('commerce_products')
      .update(completePayload)
      .eq('id', id)
      .eq('owner_id', user.id)
      .select('id')
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (!data) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    return NextResponse.redirect(
      new URL(`/commerce-intelligence/products/${data.id}?saved=1`, request.url),
      303,
    );
  }

  const { data, error } = await supabase
    .from('commerce_products')
    .insert({ ...completePayload, owner_id: user.id })
    .select('id')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.redirect(
    new URL(`/commerce-intelligence/products/${data.id}?saved=1`, request.url),
    303,
  );
}
