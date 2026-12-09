import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyzeCommerceSources,
  getResearchProviderReadiness,
  runCommerceResearch,
} from './research.ts';

test('accepts the configured commerce worker enabled flag as a readiness alias', () => {
  const previousEnabled = process.env.COMMERCE_RESEARCH_WORKER_ENABLED;
  const previousConfigured = process.env.COMMERCE_RESEARCH_WORKER_CONFIGURED;
  process.env.COMMERCE_RESEARCH_WORKER_ENABLED = 'true';
  delete process.env.COMMERCE_RESEARCH_WORKER_CONFIGURED;
  try {
    assert.equal(getResearchProviderReadiness().workerConfigured, true);
  } finally {
    if (previousEnabled === undefined) delete process.env.COMMERCE_RESEARCH_WORKER_ENABLED;
    else process.env.COMMERCE_RESEARCH_WORKER_ENABLED = previousEnabled;
    if (previousConfigured === undefined) delete process.env.COMMERCE_RESEARCH_WORKER_CONFIGURED;
    else process.env.COMMERCE_RESEARCH_WORKER_CONFIGURED = previousConfigured;
  }
});

test('specialist analysis receives prior findings and only retains source-indexed claims', async () => {
  const originalFetch = globalThis.fetch;
  const priorEnv = {
    groqKey: process.env.GROQ_API_KEY,
    groqModel: process.env.GROQ_MODEL,
  };
  process.env.GROQ_API_KEY = 'test-secret';
  process.env.GROQ_MODEL = 'test-model';
  const prompts: Record<string, unknown>[] = [];
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    prompts.push(JSON.parse(body.messages[1].content));
    return Response.json({
      model: 'test-model',
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: 'A specialist summary supported by the supplied source.',
              findings: [
                {
                  sourceIndex: 0,
                  claim: 'The source discusses customer preferences.',
                  evidenceType: 'customer_need',
                  confidence: 70,
                },
                {
                  sourceIndex: 3,
                  claim: 'This source index does not exist.',
                  evidenceType: 'demand',
                  confidence: 90,
                },
              ],
              limitations: ['Search snippets remain unverified.'],
            }),
          },
        },
      ],
      usage: { prompt_tokens: 15, completion_tokens: 20 },
    });
  };

  try {
    const result = await analyzeCommerceSources({
      researchQuestion: 'Identify customer preferences',
      geography: 'South Africa',
      agentName: 'customer_intelligence',
      focus: 'Find evidence-backed customer needs.',
      sources: [
        {
          title: 'Customer source',
          url: 'https://research.test/customer',
          snippet: 'A public snippet about customer preferences.',
          query: 'customer preferences',
          retrievedAt: new Date().toISOString(),
        },
      ],
      chiefFindings: [
        {
          sourceIndex: 0,
          claim: 'Chief finding for shared context.',
          evidenceType: 'customer_need',
          confidence: 60,
        },
      ],
      priorAgentResults: [
        {
          agentName: 'market_intelligence',
          summary: 'Market context from a previous agent.',
          findings: [],
        },
      ],
    });
    assert.equal(result.value.findings.length, 1);
    assert.equal(result.value.findings[0].sourceIndex, 0);
    assert.equal(prompts[0].specialistFocus, 'Find evidence-backed customer needs.');
    assert.equal(Array.isArray(prompts[0].chiefFindings), true);
    assert.equal(Array.isArray(prompts[0].priorAgentResults), true);
  } finally {
    globalThis.fetch = originalFetch;
    if (priorEnv.groqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = priorEnv.groqKey;
    if (priorEnv.groqModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = priorEnv.groqModel;
  }
});

test('research results retain only source-backed model findings', async () => {
  const originalFetch = globalThis.fetch;
  const priorEnv = {
    groqKey: process.env.GROQ_API_KEY,
    groqModel: process.env.GROQ_MODEL,
    searchUrl: process.env.COMMERCE_SEARXNG_URL,
    secondaryUrl: process.env.COMMERCE_SECONDARY_LLM_BASE_URL,
    secondaryKey: process.env.COMMERCE_SECONDARY_LLM_API_KEY,
    secondaryModel: process.env.COMMERCE_SECONDARY_LLM_MODEL,
  };
  process.env.GROQ_API_KEY = 'test-secret';
  process.env.GROQ_MODEL = 'test-model';
  process.env.COMMERCE_SEARXNG_URL = 'http://searx.test';
  delete process.env.COMMERCE_SECONDARY_LLM_BASE_URL;
  delete process.env.COMMERCE_SECONDARY_LLM_API_KEY;
  delete process.env.COMMERCE_SECONDARY_LLM_MODEL;

  let modelCall = 0;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'searx.test') {
      return Response.json({
        results: [
          {
            title: `Result for ${url.searchParams.get('q')}`,
            url: `https://research.test/${encodeURIComponent(url.searchParams.get('q') || '')}`,
            content: 'Public snippet describing customer product preferences.',
          },
        ],
      });
    }

    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-secret');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.response_format.type, 'json_object');
    modelCall += 1;
    const content =
      modelCall === 1
        ? JSON.stringify({
            queries: ['customer needs for family apparel', 'family apparel market trends'],
          })
        : JSON.stringify({
            summary: 'Search snippets indicate a possible customer need; verify source pages.',
            findings: [
              {
                sourceIndex: 0,
                claim: 'A source snippet discusses customer product preferences.',
                evidenceType: 'customer_need',
                confidence: 55,
              },
              {
                sourceIndex: 99,
                claim: 'This source index does not exist.',
                evidenceType: 'demand',
                confidence: 90,
              },
            ],
            limitations: ['Search snippets are unverified.'],
          });
    return Response.json({
      model: 'test-model',
      choices: [{ message: { content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 12 },
    });
  };

  try {
    const result = await runCommerceResearch('Identify customer needs', 'South Africa');
    assert.equal(result.queryProvider, 'groq');
    assert.equal(result.analysisProvider, 'groq');
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].sourceIndex, 0);
    assert.equal(result.sources[0].url.startsWith('https://research.test/'), true);
    assert.equal(modelCall, 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (priorEnv.groqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = priorEnv.groqKey;
    if (priorEnv.groqModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = priorEnv.groqModel;
    if (priorEnv.searchUrl === undefined) delete process.env.COMMERCE_SEARXNG_URL;
    else process.env.COMMERCE_SEARXNG_URL = priorEnv.searchUrl;
    if (priorEnv.secondaryUrl === undefined) delete process.env.COMMERCE_SECONDARY_LLM_BASE_URL;
    else process.env.COMMERCE_SECONDARY_LLM_BASE_URL = priorEnv.secondaryUrl;
    if (priorEnv.secondaryKey === undefined) delete process.env.COMMERCE_SECONDARY_LLM_API_KEY;
    else process.env.COMMERCE_SECONDARY_LLM_API_KEY = priorEnv.secondaryKey;
    if (priorEnv.secondaryModel === undefined) delete process.env.COMMERCE_SECONDARY_LLM_MODEL;
    else process.env.COMMERCE_SECONDARY_LLM_MODEL = priorEnv.secondaryModel;
  }
});

test('Tavily search and extraction preserve source content and reuse cached requests', async () => {
  const originalFetch = globalThis.fetch;
  const previous = {
    groqKey: process.env.GROQ_API_KEY,
    groqModel: process.env.GROQ_MODEL,
    tavilyKey: process.env.TAVILY_API_KEY,
    searxngUrl: process.env.COMMERCE_SEARXNG_URL,
    provider: process.env.COMMERCE_RESEARCH_PROVIDER,
    secondaryUrl: process.env.COMMERCE_SECONDARY_LLM_BASE_URL,
    secondaryKey: process.env.COMMERCE_SECONDARY_LLM_API_KEY,
    secondaryModel: process.env.COMMERCE_SECONDARY_LLM_MODEL,
  };
  process.env.GROQ_API_KEY = 'test-secret';
  process.env.GROQ_MODEL = 'test-model';
  delete process.env.TAVILY_API_KEY;
  delete process.env.COMMERCE_SEARXNG_URL;
  delete process.env.COMMERCE_RESEARCH_PROVIDER;
  delete process.env.COMMERCE_SECONDARY_LLM_BASE_URL;
  delete process.env.COMMERCE_SECONDARY_LLM_API_KEY;
  delete process.env.COMMERCE_SECONDARY_LLM_MODEL;

  const cacheEntries = new Map<string, unknown>();
  const prompts: Record<string, unknown>[] = [];
  let searchCalls = 0;
  let extractionCalls = 0;
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(body.messages[0].content).includes('query planner')) {
      return Response.json({
        model: 'test-model',
        choices: [
          {
            message: {
              content: JSON.stringify({
                queries: ['family travel organisers', 'family travel organisers'],
              }),
            },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 10 },
      });
    }

    prompts.push(JSON.parse(body.messages[1].content));
    return Response.json({
      model: 'test-model',
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: 'The extracted sources suggest a customer need requiring verification.',
              findings: [
                {
                  sourceIndex: 0,
                  claim: 'The source discusses family travel organisation.',
                  evidenceType: 'customer_need',
                  confidence: 55,
                },
              ],
              limitations: ['Provider content requires owner review.'],
            }),
          },
        },
      ],
      usage: { prompt_tokens: 20, completion_tokens: 15 },
    });
  };

  const tavilyClient = {
    async search(query: string) {
      searchCalls += 1;
      return {
        query,
        responseTime: 0.1,
        images: [],
        requestId: 'tavily-search-1',
        usage: { credits: 1 },
        results: [
          {
            id: 'result-1',
            title: 'Family travel organisers',
            url: 'https://research.test/organisers',
            content: 'Search summary about organising family travel items.',
            score: 0.9,
            publishedDate: '2026-12-01',
          },
          {
            id: 'result-2',
            title: 'Travel storage for families',
            url: 'https://research.test/storage',
            content: 'Search summary about family travel storage.',
            score: 0.8,
            publishedDate: '2026-12-02',
          },
        ],
      };
    },
    async extract(urls: string[]) {
      extractionCalls += 1;
      return {
        responseTime: 0.2,
        requestId: 'tavily-extract-1',
        usage: { credits: 2 },
        failedResults: [],
        results: urls.map((url, index) => ({
          url,
          title: index === 0 ? 'Extracted family travel organisers' : null,
          rawContent: `Full extracted source content for ${url}.`,
        })),
      };
    },
  };
  const cache = {
    async get(key: string) {
      return cacheEntries.get(key) ?? null;
    },
    async set(key: string, _provider: string, payload: Record<string, unknown>) {
      cacheEntries.set(key, payload);
    },
  };

  try {
    const first = await runCommerceResearch(
      'Find family travel organisation needs',
      'South Africa',
      { tavilyClient, cache },
    );
    const second = await runCommerceResearch(
      'Find family travel organisation needs',
      'South Africa',
      { tavilyClient, cache },
    );

    assert.equal(first.searchProvider, 'tavily');
    assert.equal(first.sources[0].retrievalType, 'extracted');
    assert.match(first.sources[0].content || '', /Full extracted source content/);
    assert.equal(first.sources[0].title, 'Extracted family travel organisers');
    assert.equal(first.researchUsage.tavilyCreditsUsed, 3);
    assert.equal(second.sources[0].retrievedAt, first.sources[0].retrievedAt);
    assert.equal(second.researchUsage.tavilyCreditsUsed, 0);
    assert.equal(
      second.researchUsage.requests.every((request) => request.cached),
      true,
    );
    assert.equal(searchCalls, 1);
    assert.equal(extractionCalls, 1);
    assert.equal(
      (prompts[0].sources as Array<{ retrievedContent: string }>)[0].retrievedContent.includes(
        'Full extracted source content',
      ),
      true,
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (previous.groqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = previous.groqKey;
    if (previous.groqModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = previous.groqModel;
    if (previous.tavilyKey === undefined) delete process.env.TAVILY_API_KEY;
    else process.env.TAVILY_API_KEY = previous.tavilyKey;
    if (previous.searxngUrl === undefined) delete process.env.COMMERCE_SEARXNG_URL;
    else process.env.COMMERCE_SEARXNG_URL = previous.searxngUrl;
    if (previous.provider === undefined) delete process.env.COMMERCE_RESEARCH_PROVIDER;
    else process.env.COMMERCE_RESEARCH_PROVIDER = previous.provider;
    if (previous.secondaryUrl === undefined) delete process.env.COMMERCE_SECONDARY_LLM_BASE_URL;
    else process.env.COMMERCE_SECONDARY_LLM_BASE_URL = previous.secondaryUrl;
    if (previous.secondaryKey === undefined) delete process.env.COMMERCE_SECONDARY_LLM_API_KEY;
    else process.env.COMMERCE_SECONDARY_LLM_API_KEY = previous.secondaryKey;
    if (previous.secondaryModel === undefined) delete process.env.COMMERCE_SECONDARY_LLM_MODEL;
    else process.env.COMMERCE_SECONDARY_LLM_MODEL = previous.secondaryModel;
  }
});

test('Tavily caches empty results so retries do not spend credits on duplicate searches', async () => {
  const originalFetch = globalThis.fetch;
  const previous = {
    groqKey: process.env.GROQ_API_KEY,
    groqModel: process.env.GROQ_MODEL,
    tavilyKey: process.env.TAVILY_API_KEY,
    searxngUrl: process.env.COMMERCE_SEARXNG_URL,
  };
  process.env.GROQ_API_KEY = 'test-secret';
  process.env.GROQ_MODEL = 'test-model';
  delete process.env.TAVILY_API_KEY;
  delete process.env.COMMERCE_SEARXNG_URL;
  let searchCalls = 0;
  const entries = new Map<string, unknown>();
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    assert.match(String(body.messages[0].content), /query planner/);
    return Response.json({
      model: 'test-model',
      choices: [{ message: { content: JSON.stringify({ queries: ['low-evidence product'] }) } }],
      usage: { prompt_tokens: 5, completion_tokens: 5 },
    });
  };
  const tavilyClient = {
    async search() {
      searchCalls += 1;
      return {
        query: 'low-evidence product',
        responseTime: 0.1,
        images: [],
        requestId: 'empty-search',
        usage: { credits: 1 },
        results: [],
      };
    },
    async extract() {
      throw new Error('Extraction should not run when search has no sources.');
    },
  };
  const cache = {
    async get(key: string) {
      return entries.get(key) ?? null;
    },
    async set(key: string, _provider: string, payload: Record<string, unknown>) {
      entries.set(key, payload);
    },
  };

  try {
    await assert.rejects(
      runCommerceResearch('Find evidence', 'South Africa', { tavilyClient, cache }),
      /No research provider returned usable public source content/,
    );
    await assert.rejects(
      runCommerceResearch('Find evidence', 'South Africa', { tavilyClient, cache }),
      /No research provider returned usable public source content/,
    );
    assert.equal(searchCalls, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (previous.groqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = previous.groqKey;
    if (previous.groqModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = previous.groqModel;
    if (previous.tavilyKey === undefined) delete process.env.TAVILY_API_KEY;
    else process.env.TAVILY_API_KEY = previous.tavilyKey;
    if (previous.searxngUrl === undefined) delete process.env.COMMERCE_SEARXNG_URL;
    else process.env.COMMERCE_SEARXNG_URL = previous.searxngUrl;
  }
});
