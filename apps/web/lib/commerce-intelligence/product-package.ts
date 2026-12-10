export type ListingPackage = {
  title: string;
  description: string;
  keySellingPoints: string[];
  specifications: string;
  keywords: string[];
  category: string;
  suggestedPriceZar: number | null;
  intendedUse: string;
  listingContent: string;
};

export type ConceptImage = {
  url: string;
  note: string;
  sourceName: string;
  sourceUrl: string;
};

export type ProductDevelopment = {
  name: string;
  description: string;
  features: string[];
  specifications: Record<string, string>;
  variations: Array<Record<string, string>>;
  targetAudience: string;
  intendedUse: string;
  differentiation: string;
  imageBrief: string;
  missingInformation: string[];
  risks: string[];
  confidence: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function stringValue(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function stringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

export function getListingPackage(value: unknown): ListingPackage | null {
  if (!isRecord(value) || !isRecord(value.listingPackage)) return null;
  const packageValue = value.listingPackage;
  const suggestedPriceZar =
    typeof packageValue.suggestedPriceZar === 'number' &&
    Number.isFinite(packageValue.suggestedPriceZar)
      ? packageValue.suggestedPriceZar
      : null;
  return {
    title: stringValue(packageValue.title),
    description: stringValue(packageValue.description),
    keySellingPoints: stringArray(packageValue.keySellingPoints),
    specifications: stringValue(packageValue.specifications),
    keywords: stringArray(packageValue.keywords),
    category: stringValue(packageValue.category),
    suggestedPriceZar,
    intendedUse: stringValue(packageValue.intendedUse),
    listingContent: stringValue(packageValue.listingContent),
  };
}

export function getConceptImage(value: unknown): ConceptImage | null {
  if (!isRecord(value) || !isRecord(value.conceptImage)) return null;
  const image = value.conceptImage;
  const url = stringValue(image.url);
  if (!url) return null;
  return {
    url,
    note: stringValue(image.note),
    sourceName: stringValue(image.sourceName),
    sourceUrl: stringValue(image.sourceUrl),
  };
}

export function getProductDevelopment(value: unknown): ProductDevelopment | null {
  if (!isRecord(value) || !isRecord(value.productDevelopment)) return null;
  const development = value.productDevelopment;
  return {
    name: stringValue(development.name),
    description: stringValue(development.description),
    features: stringArray(development.features),
    specifications: isRecord(development.specifications)
      ? Object.fromEntries(
          Object.entries(development.specifications).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string',
          ),
        )
      : {},
    variations: Array.isArray(development.variations)
      ? development.variations.filter(
          (item): item is Record<string, string> =>
            isRecord(item) && Object.values(item).every((entry) => typeof entry === 'string'),
        )
      : [],
    targetAudience: stringValue(development.targetAudience),
    intendedUse: stringValue(development.intendedUse),
    differentiation: stringValue(development.differentiation),
    imageBrief: stringValue(development.imageBrief),
    missingInformation: stringArray(development.missingInformation),
    risks: stringArray(development.risks),
    confidence:
      typeof development.confidence === 'number' && Number.isFinite(development.confidence)
        ? development.confidence
        : 0,
  };
}

export function mergeListingPackage(value: unknown, packageValue: ListingPackage) {
  const base = isRecord(value) ? value : {};
  return {
    ...base,
    listingPackage: {
      ...packageValue,
      updatedAt: new Date().toISOString(),
    },
  };
}

export function mergeConceptImage(value: unknown, image: ConceptImage) {
  const base = isRecord(value) ? value : {};
  return {
    ...base,
    conceptImage: {
      ...image,
      updatedAt: new Date().toISOString(),
    },
  };
}

export function mergeProductDevelopment(
  value: unknown,
  development: ProductDevelopment,
  listingPackage: ListingPackage,
) {
  const base = isRecord(value) ? value : {};
  return {
    ...base,
    productDevelopment: {
      ...development,
      updatedAt: new Date().toISOString(),
    },
    listingPackage: {
      ...listingPackage,
      updatedAt: new Date().toISOString(),
    },
  };
}
