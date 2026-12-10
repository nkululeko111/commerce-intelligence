type ProductPageSource = {
  id: string;
  name: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isHttpUrl(value: unknown) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      Boolean(url.hostname)
    );
  } catch {
    return false;
  }
}

export function createPublicProductSlug(product: ProductPageSource) {
  const name = product.name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  const suffix = product.id.replaceAll('-', '').slice(0, 8).toLowerCase();
  return `${name || 'product'}-${suffix}`;
}

export function getProductPageReadiness(product: Record<string, unknown>) {
  const missing: string[] = [];
  if (typeof product.name !== 'string' || !product.name.trim()) missing.push('product name');
  if (typeof product.description !== 'string' || !product.description.trim())
    missing.push('description');
  if (typeof product.category !== 'string' || !product.category.trim()) missing.push('category');
  if (!Number.isFinite(Number(product.selling_price_zar)) || Number(product.selling_price_zar) <= 0)
    missing.push('positive selling price');
  if (!isHttpUrl(product.image_url)) missing.push('product image URL');
  if (product.image_rights_status !== 'authorized') missing.push('authorized image rights');
  if (!isHttpUrl(product.image_source_url)) missing.push('image source URL');
  if (typeof product.image_source_name !== 'string' || !product.image_source_name.trim())
    missing.push('image source name');
  const specifications = isRecord(product.specifications)
    ? Object.fromEntries(
        Object.entries(product.specifications).filter(
          ([key]) =>
            key !== 'listingPackage' && key !== 'conceptImage' && key !== 'productDevelopment',
        ),
      )
    : {};
  if (Object.keys(specifications).length === 0) missing.push('product specifications');
  if (!Array.isArray(product.variants)) missing.push('variation information');
  return missing;
}

export function getPublicProductPageUrl(slug: string, requestUrl: string) {
  const configuredBase =
    process.env.COMMERCE_PUBLIC_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  const baseUrl = configuredBase ? new URL(configuredBase) : new URL(requestUrl);
  if (!['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password) {
    throw new Error('The configured public site URL must be a public HTTP or HTTPS origin.');
  }
  return new URL(`/p/${encodeURIComponent(slug)}`, baseUrl.origin).toString();
}

export type PublicProductPageData = {
  name: string;
  description: string;
  category: string;
  market: string;
  targetAudience: string | null;
  specifications: Record<string, unknown>;
  variants: unknown[];
  sellingPriceZar: number;
  imageUrl: string;
  publishedAt?: string;
};

export function isPublicProductPageData(value: unknown): value is PublicProductPageData {
  if (!isRecord(value)) return false;
  return (
    typeof value.name === 'string' &&
    typeof value.description === 'string' &&
    typeof value.category === 'string' &&
    typeof value.market === 'string' &&
    (value.targetAudience === null || typeof value.targetAudience === 'string') &&
    isRecord(value.specifications) &&
    Array.isArray(value.variants) &&
    typeof value.sellingPriceZar === 'number' &&
    typeof value.imageUrl === 'string' &&
    (!('publishedAt' in value) || typeof value.publishedAt === 'string')
  );
}
