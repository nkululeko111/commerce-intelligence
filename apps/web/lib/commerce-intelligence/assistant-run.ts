import {
  buildSearchQueries,
  cheapestSupplier,
  FREE_GROQ_MODEL,
  groundAmount,
  groqModelFromEnv,
  priceFromCost,
  publicHttpUrl,
  shouldResearch,
  type AssistantAction,
  type AssistantSource,
  type CommerceOpportunity,
  type ProductImage,
  type SupplierLead,
} from './assistant';

type TurnInput = {
  message: string;
  action?: AssistantAction | null;
  product?: CommerceOpportunity | null;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
};

type TurnResult = {
  reply: string;
  products: CommerceOpportunity[];
  limitations: string[];
  sources: AssistantSource[];
  provider: string | null;
  model: string | null;
  researched: boolean;
};

type RawSupplier = {
  name?: unknown;
  country?: unknown;
  sourceIndex?: unknown;
  listedPrice?: unknown;
  currency?: unknown;
  minimumOrderQuantity?: unknown;
  shipping?: unknown;
  availability?: unknown;
};

const memoryCache = new Map<string, { expiresAt: number; payload: AssistantSource[] }>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, max = 700) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

function textList(value: unknown, maxItems = 6, maxLength = 240) {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((item) => {
      const line = text(item, maxLength);
      return line ? [line] : [];
    })
    .slice(0, maxItems);
}

function numberValue(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/[, ]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function sourceIndex(value: unknown, count: number) {
  const index = numberValue(value);
  if (index == null || !Number.isInteger(index) || index < 0 || index >= count) return null;
  return index;
}

function significantTokens(value: string) {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 4 && !['with', 'from', 'that', 'this', 'your', 'south', 'africa'].includes(token));
}

function collectImages(
  value: unknown,
  sourceUrl: string,
  sourceName: string,
): ProductImage[] {
  if (!Array.isArray(value)) return [];
  const images: ProductImage[] = [];
  for (const item of value) {
    const url = publicHttpUrl(typeof item === 'string' ? item : isRecord(item) ? item.url : null);
    if (!url || images.some((image) => image.url === url)) continue;
    images.push({
      url,
      sourceUrl,
      sourceName,
      description: text(isRecord(item) ? item.description : '', 240),
      usage: 'research_reference',
    });
    if (images.length === 4) break;
  }
  return images;
}

async function searchTavily(queries: string[], apiKey: string) {
  const sources: AssistantSource[] = [];
  const limitations: string[] = [];
  let credits = 0;
  for (const query of queries.slice(0, 2)) {
    const cacheKey = query.toLowerCase();
    const cached = memoryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      sources.push(...cached.payload);
      limitations.push(`Reused research already retrieved for “${query}”.`);
      continue;
    }
    try {
      const tavilyResponse = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          search_depth: 'basic',
          max_results: 5,
          include_images: true,
          include_image_descriptions: true,
          include_usage: true,
          safe_search: true,
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!tavilyResponse.ok) {
        const detail = (await tavilyResponse.text()).slice(0, 300);
        throw new Error(`Tavily returned HTTP ${tavilyResponse.status}${detail ? `: ${detail}` : ''}`);
      }
      const response = (await tavilyResponse.json()) as {
        usage?: { credits?: number };
        results?: Array<{
          title?: string;
          url?: string;
          content?: string;
          images?: unknown[];
        }>;
      };
      credits += response.usage?.credits || 0;
      const retrievedAt = new Date().toISOString();
      const found = (response.results || []).flatMap((result): AssistantSource[] => {
        const url = publicHttpUrl(result.url);
        const title = text(result.title, 180);
        const content = text(result.content, 900);
        if (!url || !title || !content) return [];
        return [
          {
            title,
            url,
            content,
            retrievedAt,
            images: collectImages(result.images, url, title),
          },
        ];
      });
      memoryCache.set(cacheKey, { expiresAt: Date.now() + 6 * 60 * 60 * 1000, payload: found });
      if (found.length === 0) limitations.push(`Tavily returned no usable public results for “${query}”.`);
      sources.push(...found);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Tavily search failed.';
      limitations.push(message.slice(0, 400));
      if (/credit|quota|limit|429|432/i.test(message)) break;
    }
  }
  const deduped: AssistantSource[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    if (seen.has(source.url)) continue;
    seen.add(source.url);
    deduped.push(source);
  }
  if (credits > 0) limitations.push(`Tavily reported ${credits} credit(s) for this request.`);
  return { sources: deduped.slice(0, 6), limitations };
}

type ProviderCall = {
  name: string;
  model: string;
  complete: (system: string, user: string) => Promise<string>;
};

function providers(): ProviderCall[] {
  const selected = process.env.AI_PROVIDER?.trim().toLowerCase() || 'groq';
  const calls: ProviderCall[] = [];
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const groqModel = groqModelFromEnv();
  if (groqKey) {
    calls.push({
      name: 'groq',
      model: groqModel,
      complete: (system, user) =>
        openAiComplete(
          'https://api.groq.com/openai/v1/chat/completions',
          groqKey,
          groqModel,
          system,
          user,
          true,
        ),
    });
  }
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey && selected === 'gemini') {
    const model = process.env.AI_MODEL?.trim() || 'gemini-2.5-flash';
    calls.unshift({
      name: 'gemini',
      model,
      complete: (system, user) => geminiComplete(geminiKey, model, system, user),
    });
  }
  const ollama = process.env.OLLAMA_BASE_URL?.trim();
  if (ollama && selected === 'ollama') {
    const model = process.env.AI_MODEL?.trim() || 'llama3.2';
    calls.unshift({
      name: 'ollama',
      model,
      complete: (system, user) =>
        openAiComplete(
          `${ollama.replace(/\/$/, '')}/v1/chat/completions`,
          'ollama',
          model,
          system,
          user,
          false,
        ),
    });
  }
  if (selected === 'groq') return calls.filter((call) => call.name === 'groq').concat(calls.filter((call) => call.name !== 'groq'));
  return calls;
}

async function openAiComplete(
  url: string,
  apiKey: string,
  model: string,
  system: string,
  user: string,
  groq: boolean,
) {
  let lastError = 'The model request failed.';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0,
      max_completion_tokens: 2200,
    };
    if (groq) {
      body.response_format = { type: 'json_object' };
      body.reasoning_effort = 'low';
    }
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 400).replaceAll(apiKey, '[redacted]');
      lastError = `The model provider returned HTTP ${response.status}: ${detail}`;
      if (response.status === 400 && groq && attempt === 0) {
        delete body.reasoning_effort;
        continue;
      }
      if (response.status < 500 && response.status !== 429) break;
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
      continue;
    }
    const completion = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const content = completion.choices?.[0]?.message?.content;
    if (typeof content === 'string' && content.trim()) return content;
    lastError = 'The model returned no content.';
    break;
  }
  throw new Error(lastError);
}

async function geminiComplete(apiKey: string, model: string, system: string, user: string) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 2200 },
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 400).replaceAll(apiKey, '[redacted]');
    throw new Error(`Gemini returned HTTP ${response.status}: ${detail}`);
  }
  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = payload.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || '';
  if (!content.trim()) throw new Error('Gemini returned no content.');
  return content;
}

function parseModelJson(content: string) {
  const trimmed = content.trim().replace(/^```json\s*/i, '').replace(/```$/i, '');
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('The model did not return JSON.');
  const value: unknown = JSON.parse(trimmed.slice(start, end + 1));
  if (!isRecord(value)) throw new Error('The model response was not a JSON object.');
  return value;
}

function citedText(sources: AssistantSource[], indexes: number[]) {
  return indexes
    .map((index) => sources[index])
    .filter(Boolean)
    .map((source) => `${source.title}\n${source.content}`)
    .join('\n');
}

function normaliseOpportunity(
  value: unknown,
  sources: AssistantSource[],
  limitations: string[],
): CommerceOpportunity | null {
  if (!isRecord(value)) return null;
  const indexes = Array.isArray(value.sourceIndexes)
    ? value.sourceIndexes.flatMap((item) => {
        const index = sourceIndex(item, sources.length);
        return index == null ? [] : [index];
      })
    : [];
  const uniqueIndexes = [...new Set(indexes)];
  if (uniqueIndexes.length === 0) return null;
  const evidence = citedText(sources, uniqueIndexes);
  const name = text(value.name, 120);
  const tokens = significantTokens(name);
  if (!name || !tokens.some((token) => evidence.toLowerCase().includes(token))) {
    limitations.push(`Dropped a recommendation because its name was not supported by the cited pages.`);
    return null;
  }
  const citedSources = uniqueIndexes.map((index) => sources[index]);
  const images = citedSources.flatMap((source) => source.images).slice(0, 4);
  const sourcingIndex = sourceIndex(isRecord(value.sourcing) ? value.sourcing.sourceIndex : null, sources.length);
  const sourcingSource = sourcingIndex == null ? null : sources[sourcingIndex];
  const sourcingRaw = numberValue(isRecord(value.sourcing) ? value.sourcing.amount : null);
  const sourcingGrounded =
    sourcingSource && sourcingRaw != null
      ? groundAmount(
          `${sourcingSource.title} ${sourcingSource.content}`,
          sourcingRaw,
          text(isRecord(value.sourcing) ? value.sourcing.currency : '', 8),
        )
      : null;
  const retailRaw = numberValue(value.retailPriceZar);
  const retailIndex = sourceIndex(value.retailSourceIndex, sources.length);
  const retailSource = retailIndex == null ? null : sources[retailIndex];
  const retailGrounded =
    retailSource && retailRaw != null
      ? groundAmount(`${retailSource.title} ${retailSource.content}`, retailRaw, 'ZAR')
      : null;

  const suppliers: SupplierLead[] = [];
  if (Array.isArray(value.suppliers)) {
    for (const item of value.suppliers.slice(0, 4)) {
      if (!isRecord(item)) continue;
      const supplier = item as RawSupplier;
      const index = sourceIndex(supplier.sourceIndex, sources.length);
      const source = index == null ? null : sources[index];
      if (!source) continue;
      const proposedName = text(supplier.name, 120);
      const pageText = `${source.title} ${source.content}`;
      const nameOk = proposedName && pageText.toLowerCase().includes(proposedName.toLowerCase());
      const price = numberValue(supplier.listedPrice);
      const grounded = price == null ? null : groundAmount(pageText, price, text(supplier.currency, 8));
      const country = text(supplier.country, 60);
      const orderText = text(supplier.minimumOrderQuantity, 40);
      const shippingText = text(supplier.shipping, 180);
      suppliers.push({
        name: nameOk ? proposedName : source.title,
        country: country && pageText.toLowerCase().includes(country.toLowerCase()) ? country : 'Not stated',
        url: source.url,
        listedPrice: grounded?.amount ?? null,
        currency: grounded?.currency ?? null,
        minimumOrderQuantity:
          orderText && pageText.toLowerCase().includes(orderText.toLowerCase()) ? orderText : null,
        shipping:
          shippingText && pageText.toLowerCase().includes(shippingText.toLowerCase().slice(0, 24))
            ? shippingText
            : null,
        availability: 'Not stated',
        verification: 'supplier_advertised',
        priceStatus: grounded ? 'advertised' : 'missing',
      });
    }
  }
  if (suppliers.length === 0) {
    const first = citedSources[0];
    suppliers.push({
      name: first.title,
      country: 'Not stated',
      url: first.url,
      listedPrice: sourcingGrounded?.amount ?? null,
      currency: sourcingGrounded?.currency ?? null,
      minimumOrderQuantity: null,
      shipping: null,
      availability: 'Not stated',
      verification: 'supplier_advertised',
      priceStatus: sourcingGrounded ? 'advertised' : 'missing',
    });
  }

  const cheapest = cheapestSupplier(suppliers);
  const sourcingAmount = sourcingGrounded?.amount ?? cheapest.supplier?.listedPrice ?? null;
  const sourcingCurrency = sourcingGrounded?.currency ?? cheapest.supplier?.currency ?? null;
  const priced =
    sourcingAmount != null && sourcingCurrency
      ? priceFromCost({
          sourcingAmount,
          sourcingCurrency,
          advertisedSellingPriceZar: retailGrounded?.currency === 'ZAR' ? retailGrounded.amount : null,
        })
      : null;

  if (
    sourcingAmount == null ||
    sourcingCurrency !== 'ZAR' ||
    priced?.sellingPriceZar == null ||
    !Number.isFinite(priced.sellingPriceZar) ||
    priced.sellingPriceZar <= 0
  ) {
    limitations.push(
      'Dropped a recommendation because a credible ZAR supplier purchase price and usable selling price could not both be established.',
    );
    return null;
  }

  const specifications: Record<string, string> = {};
  if (isRecord(value.specifications)) {
    for (const [key, spec] of Object.entries(value.specifications).slice(0, 8)) {
      const label = text(key, 40);
      const detail = text(spec, 160);
      if (label && detail && evidence.toLowerCase().includes(detail.toLowerCase().slice(0, 24))) {
        specifications[label] = detail;
      }
    }
  }

  const missing = textList(value.missingInformation, 8);
  if (!images.length) missing.push('No product image was present on the cited source result.');
  if (sourcingAmount == null) missing.push('No advertised sourcing price was found in the cited pages.');
  if (!retailGrounded) missing.push('No advertised South African selling price was found in the cited pages.');

  const strategy = value.strategy === 'original' ? 'original' : 'proven';
  return {
    id: crypto.randomUUID(),
    name,
    category: text(value.category, 80) || 'General',
    subcategory: text(value.subcategory, 80) || 'Other',
    brand: text(value.brand, 80) || 'Not stated',
    packageQuantity: text(value.packageQuantity, 80) || 'Not stated',
    description: text(value.description, 500) || `See the cited pages for ${name}.`,
    whySell: text(value.whySell, 400) || 'The cited pages show public product information. Demand still needs your review.',
    targetCustomer: text(value.targetCustomer, 180) || 'South African shoppers',
    strategy,
    images,
    sourcingCost: {
      amount: sourcingAmount,
      currency: sourcingCurrency,
      status: sourcingAmount == null ? 'missing' : 'advertised',
      sourceUrl: sourcingGrounded ? sourcingSource?.url ?? null : cheapest.supplier?.url ?? null,
    },
    sellingPriceZar: priced?.sellingPriceZar ?? null,
    sellingPriceStatus: priced?.sellingPriceStatus ?? 'missing',
    suppliers,
    cheapestNote: cheapest.note,
    sources: citedSources.map((source) => ({
      title: source.title,
      url: source.url,
      retrievedAt: source.retrievedAt,
    })),
    features: textList(value.features).filter((feature) =>
      evidence.toLowerCase().includes(feature.toLowerCase().slice(0, 24)),
    ),
    specifications,
    variations: textList(value.variations),
    demand: textList(value.demandNotes).filter((note) =>
      evidence.toLowerCase().includes(note.toLowerCase().slice(0, 24)),
    ),
    competitors: [],
    marketGaps: textList(value.marketGaps),
    channels: textList(value.channels, 6, 80).length
      ? textList(value.channels, 6, 80)
      : ['Zar Horizon online store', 'WhatsApp', 'Facebook Marketplace', 'Amazon South Africa'],
    positioning: text(value.positioning, 400),
    marketingAngles: textList(value.marketingAngles),
    promotions: textList(value.promotions),
    bundle: {
      items: textList(isRecord(value.bundle) ? value.bundle.items : [], 6),
      rationale: text(isRecord(value.bundle) ? value.bundle.rationale : '', 400),
      extraCostZar: null,
      extraCostStatus: 'missing',
    },
    listing: {
      title: text(isRecord(value.listing) ? value.listing.title : '', 180) || name,
      description: text(isRecord(value.listing) ? value.listing.description : '', 900) || text(value.description, 500),
      keySellingPoints: textList(isRecord(value.listing) ? value.listing.keySellingPoints : []),
      keywords: textList(isRecord(value.listing) ? value.listing.keywords : [], 12, 40),
      category: text(isRecord(value.listing) ? value.listing.category : '', 80) || text(value.category, 80),
      attributes: textList(isRecord(value.listing) ? value.listing.attributes : []),
      variations: textList(isRecord(value.listing) ? value.listing.variations : []),
      socialCopy: text(isRecord(value.listing) ? value.listing.socialCopy : '', 500),
      whatsappMessage: text(isRecord(value.listing) ? value.listing.whatsappMessage : '', 500),
    },
    amazon: {
      title: text(isRecord(value.amazon) ? value.amazon.title : '', 180) || name,
      bullets: textList(isRecord(value.amazon) ? value.amazon.bullets : [], 5),
      description: text(isRecord(value.amazon) ? value.amazon.description : '', 900),
      searchTerms: textList(isRecord(value.amazon) ? value.amazon.searchTerms : [], 8, 40),
      attributes: textList(isRecord(value.amazon) ? value.amazon.attributes : []),
      category: text(isRecord(value.amazon) ? value.amazon.category : '', 80),
      imageRequirements: [
        'Main image on a pure white background, product only.',
        'Additional images may show the product in use and its scale.',
        'Use images you own or are authorised to use. Research reference images are not listing assets.',
      ],
      feeAssumption:
        'Amazon profit uses a 15% referral-fee assumption. Confirm the current category fee in Seller Central before pricing.',
    },
    assumptions: priced?.assumptions ?? [
      'Profit was not calculated because a usable advertised sourcing cost was not found.',
    ],
    missingInformation: [...new Set(missing)],
    finance: priced?.inputs ?? null,
    economics: priced?.economics ?? null,
    amazonEconomics: priced?.amazonEconomics ?? null,
  };
}

const SYSTEM = [
  'You are the Zar Horizon commerce assistant for a South African seller.',
  'Recommend what to sell, where it can be bought, whether the cited pages support a profit case, and how to sell it.',
  'Recommend specific named products with quantity, size, colour, material or variation where relevant; never return broad categories.',
  'Search for and use an advertised ZAR purchase/supplier price and a usable ZAR selling or retail price. Do not return a product if either price is missing.',
  'Do not output null for sourcingCost.amount or sellingPriceZar. If prices cannot be established, omit the product.',
  'Only claim demand or bestseller status when the supplied marketplace evidence supports it.',
  'Keep the main result listing-ready: title, description, five features, category, subcategory, brand, specifications, variations, package quantity, keywords and prices.',
  'Use only the supplied public sources. Never invent suppliers, URLs, prices, images, reviews, sales figures, certifications or specifications.',
  'Every product must include sourceIndexes that exist in the source list. Prices must be numbers that appear in the cited source, with currency.',
  'If a price or supplier is not in the sources, leave the number null and say it is missing.',
  'South Africa comes first. International suppliers are useful when they may reduce landed cost.',
  'Two strategies: proven products that already have public demand, and original Zar Horizon concepts such as family matching clothing rooted in South African culture. Label original concepts as strategy original and do not present them as an existing supplier product.',
  'Avoid claiming a generic design is original when the sources show it is already widespread.',
  'Return only JSON with reply, limitations and products. Keep reply under 120 words. Return at most the requested number of products.',
].join(' ');

export async function runAssistantTurn(input: TurnInput): Promise<TurnResult> {
  const message = input.message.replace(/\s+/g, ' ').trim().slice(0, 2000);
  const hasContext = Boolean(input.product);
  const researched = shouldResearch({ message, action: input.action, hasContext });
  const limitations: string[] = [];
  let sources: AssistantSource[] = [];

  if (researched) {
    const apiKey = process.env.TAVILY_API_KEY?.trim();
    if (!apiKey) {
      return {
        reply: 'Tavily is not configured. Add the server-side TAVILY_API_KEY on Vercel, then ask again. I will not invent research results.',
        products: [],
        limitations: ['TAVILY_API_KEY is missing.'],
        sources: [],
        provider: null,
        model: null,
        researched: false,
      };
    }
    const queries = buildSearchQueries({
      message,
      action: input.action,
      productName: input.product?.name,
    });
    const search = await searchTavily(queries, apiKey);
    sources = search.sources;
    limitations.push(...search.limitations);
    if (sources.length === 0) {
      return {
        reply: 'I could not retrieve public web results for that request. No products are recommended because there is no source evidence.',
        products: [],
        limitations,
        sources: [],
        provider: null,
        model: null,
        researched: true,
      };
    }
  }

  const available = providers();
  if (available.length === 0) {
    return {
      reply: 'No free AI provider is configured. Add GROQ_API_KEY on Vercel. The assistant uses Groq’s free-plan model and does not call a paid model by default.',
      products: [],
      limitations: ['GROQ_API_KEY is missing.'],
      sources,
      provider: null,
      model: null,
      researched,
    };
  }

  const productCap = input.action || input.product ? 1 : 4;
  const userPayload = {
    message,
    action: input.action || null,
    geography: 'South Africa',
    productCap,
    selectedProduct: input.product
      ? {
          name: input.product.name,
          category: input.product.category,
          strategy: input.product.strategy,
          sourceUrls: input.product.sources.map((source) => source.url),
          note: 'Previously shown to the user. Do not treat its prices as new evidence.',
        }
      : null,
    history: input.history.slice(-6).map((item) => ({
      role: item.role,
      content: item.content.slice(0, 400),
    })),
    sources: sources.map((source, sourceIndex) => ({
      sourceIndex,
      title: source.title,
      url: source.url,
      content: source.content.slice(0, 700),
      imageCount: source.images.length,
    })),
    requiredShape: {
      reply: 'short conversational answer',
      limitations: ['what could not be verified'],
      products: [
        {
          name: 'name using words from the sources',
          category: 'category',
          subcategory: 'specific subcategory',
          brand: 'brand printed on sources or null',
          packageQuantity: 'package quantity from sources or missing',
          strategy: 'proven or original',
          description: 'what the product is',
          whySell: 'why it may be worth selling, with uncertainty',
          targetCustomer: 'who it is for',
          sourceIndexes: [0],
          sourcing: { amount: null, currency: 'ZAR', sourceIndex: 0 },
          retailPriceZar: null,
          retailSourceIndex: 0,
          suppliers: [
            {
              name: 'name printed on the source page',
              country: 'only if the page states it',
              sourceIndex: 0,
              listedPrice: null,
              currency: 'ZAR',
              minimumOrderQuantity: null,
              shipping: null,
              availability: 'Not stated',
            },
          ],
          features: [],
          specifications: {},
          variations: [],
          demandNotes: [],
          marketGaps: [],
          channels: ['WhatsApp', 'Zar Horizon online store'],
          positioning: 'practical positioning',
          marketingAngles: [],
          promotions: [],
          bundle: { items: [], rationale: '' },
          listing: {
            title: '',
            description: '',
            keySellingPoints: [],
            keywords: [],
            category: '',
            attributes: [],
            variations: [],
            socialCopy: '',
            whatsappMessage: '',
          },
          amazon: {
            title: '',
            bullets: [],
            description: '',
            searchTerms: [],
            attributes: [],
            category: '',
          },
          missingInformation: [],
        },
      ],
    },
  };

  const errors: string[] = [];
  for (const provider of available) {
    try {
      const content = await provider.complete(SYSTEM, JSON.stringify(userPayload));
      const parsed = parseModelJson(content);
      const reply = text(parsed.reply, 900) || 'Here is what the cited pages support.';
      const modelLimitations = textList(parsed.limitations, 6);
      const products = (Array.isArray(parsed.products) ? parsed.products : [])
        .slice(0, productCap)
        .flatMap((item) => {
          const product = normaliseOpportunity(item, sources, limitations);
          return product ? [product] : [];
        });
      if (researched && products.length === 0) {
        limitations.push('No recommendation could be tied to the retrieved pages.');
      }
      return {
        reply,
        products,
        limitations: [...new Set([...limitations, ...modelLimitations])],
        sources,
        provider: provider.name,
        model: provider.model,
        researched,
      };
    } catch (error) {
      errors.push(error instanceof Error ? error.message : 'The model request failed.');
    }
  }

  return {
    reply: `I could not get a usable answer from the AI provider. ${errors[0] || 'Try again in a minute.'} No product facts were invented.`,
    products: [],
    limitations: [...limitations, ...errors],
    sources,
    provider: available[0]?.name ?? null,
    model: available[0]?.model ?? FREE_GROQ_MODEL,
    researched,
  };
}

export function assistantReadiness() {
  return {
    groqConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
    tavilyConfigured: Boolean(process.env.TAVILY_API_KEY?.trim()),
    model: groqModelFromEnv(),
    provider: process.env.AI_PROVIDER?.trim() || 'groq',
  };
}
