import {
  calculateUnitEconomics,
  type FinanceInputs,
  type UnitEconomics,
} from './finance';

export const FREE_GROQ_MODEL = 'openai/gpt-oss-120b';
export const AMAZON_FEE_ASSUMPTION = 0.15;
export const SA_VAT_RATE = 0.15;
export const TARGET_MARGIN_ASSUMPTION = 0.35;

const DEPRECATED_GROQ_MODELS = new Set(['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']);

export type AssistantAction =
  | 'find_cheaper'
  | 'compare_suppliers'
  | 'develop'
  | 'bundle'
  | 'listing'
  | 'open';

export type EvidenceLink = {
  title: string;
  url: string;
  retrievedAt: string;
};

export type ProductImage = {
  url: string;
  sourceUrl: string;
  sourceName: string;
  description: string;
  usage: 'research_reference';
};

export type SupplierLead = {
  name: string;
  country: string;
  url: string;
  listedPrice: number | null;
  currency: string | null;
  minimumOrderQuantity: string | null;
  shipping: string | null;
  availability: string;
  verification: 'supplier_advertised' | 'missing';
  priceStatus: 'advertised' | 'missing';
};

export type CommerceOpportunity = {
  id: string;
  name: string;
  category: string;
  subcategory: string;
  brand: string;
  packageQuantity: string;
  description: string;
  whySell: string;
  targetCustomer: string;
  strategy: 'proven' | 'original';
  images: ProductImage[];
  sourcingCost: {
    amount: number | null;
    currency: string | null;
    status: 'advertised' | 'missing';
    sourceUrl: string | null;
  };
  sellingPriceZar: number | null;
  sellingPriceStatus: 'advertised' | 'calculated' | 'missing';
  suppliers: SupplierLead[];
  cheapestNote: string;
  sources: EvidenceLink[];
  features: string[];
  specifications: Record<string, string>;
  variations: string[];
  demand: string[];
  competitors: Array<{
    name: string;
    priceZar: number | null;
    url: string | null;
    priceStatus: 'advertised' | 'missing';
  }>;
  marketGaps: string[];
  channels: string[];
  positioning: string;
  marketingAngles: string[];
  promotions: string[];
  bundle: {
    items: string[];
    rationale: string;
    extraCostZar: number | null;
    extraCostStatus: 'advertised' | 'missing';
  };
  listing: {
    title: string;
    description: string;
    keySellingPoints: string[];
    keywords: string[];
    category: string;
    attributes: string[];
    variations: string[];
    socialCopy: string;
    whatsappMessage: string;
  };
  amazon: {
    title: string;
    bullets: string[];
    description: string;
    searchTerms: string[];
    attributes: string[];
    category: string;
    imageRequirements: string[];
    feeAssumption: string;
  };
  assumptions: string[];
  missingInformation: string[];
  finance: FinanceInputs | null;
  economics: UnitEconomics | null;
  amazonEconomics: UnitEconomics | null;
  savedProductId?: string;
};

export type AssistantSource = EvidenceLink & {
  content: string;
  images: ProductImage[];
};

export function publicHttpUrl(value: unknown) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function groqModelFromEnv(env: {
  AI_MODEL?: string;
  GROQ_MODEL?: string;
} = {}) {
  const resolved = Object.keys(env).length ? env : {
    AI_MODEL: process.env.AI_MODEL,
    GROQ_MODEL: process.env.GROQ_MODEL,
  };
  const explicit = resolved.AI_MODEL?.trim();
  if (explicit) return explicit;
  const legacy = resolved.GROQ_MODEL?.trim();
  if (legacy && !DEPRECATED_GROQ_MODELS.has(legacy)) return legacy;
  return FREE_GROQ_MODEL;
}

export function shouldResearch(input: {
  message: string;
  action?: AssistantAction | null;
  hasContext: boolean;
}) {
  if (input.action) return true;
  const text = input.message.trim();
  if (!text) return false;
  if (/^(hi|hello|hey|thanks|thank you|ok|okay)\b/i.test(text) && text.length < 40) return false;
  const cues =
    /\b(find|search|cheaper|supplier|price|sell|product|compare|source|trend|demand|review|image|picture|bundle|listing|amazon|what should|where to buy|profit)\b/i;
  if (!input.hasContext) return cues.test(text) || text.length > 24;
  return cues.test(text);
}

export function buildSearchQueries(input: {
  message: string;
  action?: AssistantAction | null;
  productName?: string | null;
}) {
  const name = input.productName?.replace(/\s+/g, ' ').trim();
  if (input.action === 'find_cheaper' && name) {
    return [`${name} wholesale supplier lowest price`];
  }
  if (input.action === 'compare_suppliers' && name) {
    return [
      `${name} South Africa wholesaler price`,
      `${name} manufacturer wholesale price`,
    ];
  }
  if (name && input.action) return [`${name} supplier price South Africa`];
  const question = input.message.replace(/\s+/g, ' ').trim().slice(0, 160);
  return [
    `${question} exact product South Africa supplier wholesale price`,
    `${question} exact product Takealot price South Africa`,
  ];
}

function amountForms(amount: number) {
  const rounded = Math.round(amount * 100) / 100;
  const fixed = rounded.toFixed(2);
  const forms = new Set<string>([fixed, fixed.replace(/\.00$/, ''), fixed.replace(/0$/, '')]);
  const [whole, fraction] = fixed.split('.');
  if (whole.length > 3) {
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    forms.add(fraction === '00' ? grouped : `${grouped}.${fraction}`);
  }
  return [...forms].filter((form) => form.length > 0);
}

function normaliseCurrency(value: string | null | undefined) {
  if (!value) return null;
  const token = value.trim().toUpperCase();
  if (token === 'R' || token === 'ZAR') return 'ZAR';
  if (token === '$' || token === 'US$' || token === 'USD') return 'USD';
  if (token === 'EUR' || token === '€') return 'EUR';
  if (token === 'GBP' || token === '£') return 'GBP';
  if (token === 'CNY' || token === 'RMB') return 'CNY';
  return /^[A-Z]{3}$/.test(token) ? token : null;
}

function detectCurrency(before: string, after: string) {
  const prefix = /(?:USD|ZAR|EUR|GBP|CNY|US\$|R|\$|€|£)\s*$/i.exec(before)?.[0] ?? '';
  const suffix = /^\s*(?:USD|ZAR|EUR|GBP|CNY)/i.exec(after)?.[0] ?? '';
  return normaliseCurrency(prefix || suffix);
}

export function groundAmount(text: string, amount: number, claimedCurrency: string | null) {
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) return null;
  const claimed = normaliseCurrency(claimedCurrency);
  for (const form of amountForms(amount)) {
    const expression = new RegExp(
      `(?<![\\d.])${form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d.])`,
      'g',
    );
    for (const match of text.matchAll(expression)) {
      const start = match.index ?? 0;
      const detected = detectCurrency(text.slice(Math.max(0, start - 8), start), text.slice(start + match[0].length, start + match[0].length + 6));
      if (detected && claimed && detected !== claimed) continue;
      const currency = detected || claimed;
      if (!currency) continue;
      return { amount: Math.round(amount * 100) / 100, currency };
    }
  }
  return null;
}

export function cheapestSupplier(suppliers: SupplierLead[]) {
  const priced = suppliers.filter(
    (supplier) => supplier.listedPrice != null && supplier.currency && supplier.priceStatus === 'advertised',
  );
  if (priced.length === 0) {
    return { supplier: null, note: 'No advertised supplier price was found, so a cheapest option cannot be chosen.' };
  }
  const currencies = new Set(priced.map((supplier) => supplier.currency));
  if (currencies.size > 1) {
    return {
      supplier: null,
      note: 'Advertised prices use more than one currency. They are not ranked until you enter an exchange rate.',
    };
  }
  const supplier = priced.reduce((best, item) =>
    (item.listedPrice ?? Number.POSITIVE_INFINITY) < (best.listedPrice ?? Number.POSITIVE_INFINITY)
      ? item
      : best,
  );
  return {
    supplier,
    note: `${supplier.name} has the lowest advertised unit price among ${supplier.currency} prices. Shipping and duty are not included unless shown separately.`,
  };
}

export function buildFinanceInputs(input: {
  sourcingAmount: number;
  sourcingCurrency: string;
  exchangeRateZarPerUnit?: number | null;
  sellingPriceZar: number;
  extraCostZar?: number;
}): { inputs: FinanceInputs; assumptions: string[] } | { inputs: null; assumptions: string[]; error: string } {
  const currency = normaliseCurrency(input.sourcingCurrency) || input.sourcingCurrency;
  const local = currency === 'ZAR';
  const rate = local ? 1 : input.exchangeRateZarPerUnit;
  if (!local && (!rate || rate <= 0)) {
    return {
      inputs: null,
      assumptions: [],
      error: `The advertised cost is in ${currency}. Enter the rand exchange rate before a profit figure is calculated.`,
    };
  }
  const assumptions = [
    'VAT of 15% is the South African standard rate. It is applied only when VAT registered is switched on.',
    'Duty, international shipping, packaging and fulfilment start at 0 when research did not show a figure. Replace them with quotes before ordering.',
    'The direct profit figure excludes marketplace fees. The Amazon figure uses a 15% referral-fee assumption, not a Seller Central fee quote.',
    local
      ? 'The supplier currency is rand, so the exchange rate is 1.'
      : `The exchange rate is an entered planning rate of ${rate} rand per ${currency}.`,
    'Profit, margin and break-even price are calculated in application code from these inputs.',
  ];
  if (input.extraCostZar && input.extraCostZar > 0) {
    assumptions.push('Advertised bundle-extra cost is included in other variable cost.');
  }
  return {
    assumptions,
    inputs: {
      supplierCost: input.sourcingAmount,
      supplierCurrency: currency,
      exchangeRateZarPerUnit: rate ?? 1,
      internationalShipping: 0,
      insurance: 0,
      customsDutyRate: 0,
      vatRate: SA_VAT_RATE,
      vatRegistered: false,
      importVatRecoverable: false,
      sellingPriceZar: input.sellingPriceZar,
      sellingPriceIncludesVat: true,
      clearing: 0,
      localTransport: 0,
      packaging: 0,
      fulfilment: 0,
      marketplaceFeeRate: 0,
      advertisingRate: 0,
      returnsRate: 0,
      otherVariableCost: input.extraCostZar && input.extraCostZar > 0 ? input.extraCostZar : 0,
      targetContributionMargin: TARGET_MARGIN_ASSUMPTION,
    },
  };
}

export function quoteEconomics(inputs: FinanceInputs) {
  const direct = calculateUnitEconomics({ ...inputs, marketplaceFeeRate: 0 });
  const amazon = calculateUnitEconomics({
    ...inputs,
    marketplaceFeeRate: AMAZON_FEE_ASSUMPTION,
  });
  return { direct, amazon };
}

export function priceFromCost(input: {
  sourcingAmount: number;
  sourcingCurrency: string;
  exchangeRateZarPerUnit?: number | null;
  advertisedSellingPriceZar: number | null;
  extraCostZar?: number | null;
}) {
  const sellingPrice = input.advertisedSellingPriceZar ?? 1;
  const built = buildFinanceInputs({
    sourcingAmount: input.sourcingAmount,
    sourcingCurrency: input.sourcingCurrency,
    exchangeRateZarPerUnit: input.exchangeRateZarPerUnit,
    sellingPriceZar: sellingPrice,
    extraCostZar: input.extraCostZar ?? 0,
  });
  if (!built.inputs) return { ...built, economics: null, amazonEconomics: null, sellingPriceZar: null, sellingPriceStatus: 'missing' as const };
  if (input.advertisedSellingPriceZar != null) {
    const quoted = quoteEconomics(built.inputs);
    return {
      inputs: built.inputs,
      assumptions: [
        ...built.assumptions,
        'The selling price is an advertised retail figure found in a cited source, not a Zar Horizon price test.',
      ],
      economics: quoted.direct,
      amazonEconomics: quoted.amazon,
      sellingPriceZar: input.advertisedSellingPriceZar,
      sellingPriceStatus: 'advertised' as const,
    };
  }
  const suggested = calculateUnitEconomics(built.inputs).suggestedSellingPriceZar;
  if (suggested == null || suggested <= 0) {
    return {
      inputs: null,
      assumptions: built.assumptions,
      error: 'A selling price could not be calculated from the current cost assumptions.',
      economics: null,
      amazonEconomics: null,
      sellingPriceZar: null,
      sellingPriceStatus: 'missing' as const,
    };
  }
  const priced = { ...built.inputs, sellingPriceZar: suggested };
  const quoted = quoteEconomics(priced);
  return {
    inputs: priced,
    assumptions: [
      ...built.assumptions,
      'No advertised selling price was found. The selling price is the calculated price for a 35% contribution-margin target.',
    ],
    economics: quoted.direct,
    amazonEconomics: quoted.amazon,
    sellingPriceZar: suggested,
    sellingPriceStatus: 'calculated' as const,
  };
}

function money(amount: number | null, currency = 'ZAR') {
  if (amount == null) return 'Unavailable';
  try {
    return new Intl.NumberFormat('en-ZA', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function packageToMarkdown(product: CommerceOpportunity) {
  const images = product.images.length
    ? product.images
        .map(
          (image) =>
            `- Research reference image: ${image.url}\n  Source page: ${image.sourceUrl}\n  Source: ${image.sourceName}\n  Commercial listing use is not authorised by this research result.`,
        )
        .join('\n')
    : '- No verified product image was retrieved.';
  const suppliers = product.suppliers.length
    ? product.suppliers
        .map(
          (supplier) =>
            `- ${supplier.name} (${supplier.country})\n  Link: ${supplier.url}\n  Advertised price: ${supplier.listedPrice == null ? 'Unavailable' : money(supplier.listedPrice, supplier.currency || 'ZAR')}\n  Minimum order: ${supplier.minimumOrderQuantity || 'Not stated'}\n  Shipping: ${supplier.shipping || 'Not stated'}\n  Availability: ${supplier.availability}\n  Verification: ${supplier.verification}`,
        )
        .join('\n')
    : '- No supplier link was verified.';
  const economics = product.economics;
  return [
    `# ${product.name}`,
    '',
    `Category: ${product.category}`,
    `Strategy: ${product.strategy === 'original' ? 'Original Zar Horizon concept' : 'Proven commercial product'}`,
    '',
    product.description,
    '',
    `Why sell it: ${product.whySell}`,
    `Target customer: ${product.targetCustomer}`,
    '',
    '## Pictures',
    images,
    '',
    '## Sourcing',
    `Advertised sourcing cost: ${product.sourcingCost.amount == null ? 'Unavailable' : money(product.sourcingCost.amount, product.sourcingCost.currency || 'ZAR')} (${product.sourcingCost.status})`,
    product.sourcingCost.sourceUrl ? `Cost source: ${product.sourcingCost.sourceUrl}` : 'Cost source: unavailable',
    suppliers,
    product.cheapestNote,
    '',
    '## Profit',
    `Selling price: ${product.sellingPriceZar == null ? 'Unavailable' : money(product.sellingPriceZar)} (${product.sellingPriceStatus})`,
    economics
      ? [
          `Landed cost: ${money(economics.landedCostZar)}`,
          `Profit per unit before marketplace fees: ${money(economics.contributionProfitZar)}`,
          `Contribution margin: ${economics.contributionMargin == null ? 'Unavailable' : `${(economics.contributionMargin * 100).toFixed(1)}%`}`,
          `Break-even price: ${economics.breakEvenPriceZar == null ? 'Unavailable' : money(economics.breakEvenPriceZar)}`,
          product.amazonEconomics
            ? `Profit per unit after the 15% Amazon fee assumption: ${money(product.amazonEconomics.contributionProfitZar)}`
            : '',
        ]
          .filter(Boolean)
          .join('\n')
      : 'Profit was not calculated because a required cost is missing.',
    '',
    '### Assumptions',
    ...product.assumptions.map((item) => `- ${item}`),
    '',
    '## How to sell',
    product.positioning,
    ...product.channels.map((item) => `- Channel: ${item}`),
    ...product.marketingAngles.map((item) => `- Angle: ${item}`),
    ...product.promotions.map((item) => `- Promotion: ${item}`),
    '',
    '## Listing',
    product.listing.title,
    '',
    product.listing.description,
    '',
    ...product.listing.keySellingPoints.map((item) => `- ${item}`),
    '',
    `Keywords: ${product.listing.keywords.join(', ') || 'None prepared'}`,
    '',
    '### WhatsApp',
    product.listing.whatsappMessage || 'Not prepared',
    '',
    '### Social',
    product.listing.socialCopy || 'Not prepared',
    '',
    '## Amazon preparation',
    product.amazon.title,
    ...product.amazon.bullets.map((item) => `- ${item}`),
    '',
    product.amazon.description,
    '',
    `Search terms: ${product.amazon.searchTerms.join(', ') || 'None prepared'}`,
    `Fee note: ${product.amazon.feeAssumption}`,
    '',
    '## Missing information',
    ...(product.missingInformation.length
      ? product.missingInformation.map((item) => `- ${item}`)
      : ['- None recorded']),
    '',
    '## Sources',
    ...product.sources.map((source) => `- [${source.title}](${source.url})`),
    '',
    'Verified costs, advertised prices, calculated estimates and missing information are labelled above. Unlabelled model prose is not a supplier quote.',
  ].join('\n');
}

export function slugFileName(name: string) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return slug || 'product-package';
}
