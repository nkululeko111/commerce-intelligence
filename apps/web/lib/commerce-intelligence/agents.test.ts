import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commerceAgentDefinitions, runCommerceAgent } from './agents.ts';

test('registers the Chief workflow and all twelve commerce specialist roles', () => {
  assert.equal(commerceAgentDefinitions.length, 12);
  assert.equal(
    commerceAgentDefinitions.some((agent) => agent.name === 'supplier_discovery'),
    true,
  );
  assert.equal(
    commerceAgentDefinitions.some((agent) => agent.name === 'performance_intelligence'),
    true,
  );
});

test('financial agent reports missing inputs instead of inventing costs', async () => {
  const result = await runCommerceAgent('financial_intelligence', {
    researchQuestion: 'Assess product economics',
    geography: 'South Africa',
  });
  assert.equal(result.status, 'requires_input');
  assert.deepEqual(result.payload.missingInputs, ['financeInputs']);
});

test('product innovation returns source-bounded concepts as proposals', async () => {
  const originalFetch = globalThis.fetch;
  const priorEnv = {
    groqKey: process.env.GROQ_API_KEY,
    groqModel: process.env.GROQ_MODEL,
  };
  process.env.GROQ_API_KEY = 'test-secret';
  process.env.GROQ_MODEL = 'test-model';
  globalThis.fetch = async () =>
    Response.json({
      model: 'test-model',
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: 'A possible family travel product concept requires customer validation.',
              findings: [],
              limitations: ['Search snippets are unverified.'],
              concepts: [
                {
                  name: 'Coordinated travel organiser set',
                  customerProblem: 'Families need separate, identifiable travel organisers.',
                  targetAudience: 'Families travelling with young children.',
                  differentiation: 'Use coordinated family colour and name tags.',
                  productionRequirements: ['Textile sourcing', 'Name-tag production'],
                  ipRiskLevel: 'unknown',
                  ipRiskNotes: 'Review proposed names and patterns before production.',
                  sourceIndexes: [0],
                  confidence: 55,
                },
                {
                  name: 'Unsupported source concept',
                  customerProblem: 'No supporting source.',
                  targetAudience: 'Unknown',
                  differentiation: 'Unknown',
                  productionRequirements: [],
                  ipRiskLevel: 'unknown',
                  ipRiskNotes: 'Not assessed.',
                  sourceIndexes: [2],
                  confidence: 10,
                },
              ],
            }),
          },
        },
      ],
      usage: { prompt_tokens: 15, completion_tokens: 20 },
    });

  try {
    const result = await runCommerceAgent('product_innovation', {
      researchQuestion: 'Find underserved family travel product needs',
      geography: 'South Africa',
      sources: [
        {
          title: 'Family travel source',
          url: 'https://research.test/family-travel',
          snippet: "Families report difficulty keeping children's travel items organised.",
          query: 'family travel product needs',
          retrievedAt: new Date().toISOString(),
        },
      ],
    });
    assert.equal(result.status, 'succeeded');
    assert.equal(result.payload.conceptsAreProposals, true);
    assert.equal(result.payload.ipReviewRequired, true);
    const concepts = result.payload.concepts;
    assert.ok(Array.isArray(concepts));
    assert.equal(concepts.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (priorEnv.groqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = priorEnv.groqKey;
    if (priorEnv.groqModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = priorEnv.groqModel;
  }
});

test('product discovery returns five source-bounded catalogue candidates', async () => {
  const originalFetch = globalThis.fetch;
  const priorEnv = {
    groqKey: process.env.GROQ_API_KEY,
    groqModel: process.env.GROQ_MODEL,
  };
  process.env.GROQ_API_KEY = 'test-secret';
  process.env.GROQ_MODEL = 'test-model';
  globalThis.fetch = async () =>
    Response.json({
      model: 'test-model',
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: 'Five products are supported by the supplied source.',
              findings: [],
              limitations: ['The source evidence remains unverified.'],
              productCandidates: Array.from({ length: 5 }, (_, index) => ({
                name: `Candidate product ${index + 1}`,
                category: 'Consumer goods',
                targetAudience: 'South African households',
                rationale: 'The source supports this demand signal.',
                sourceIndexes: [0],
                confidence: 75,
              })),
            }),
          },
        },
      ],
      usage: { prompt_tokens: 15, completion_tokens: 20 },
    });

  try {
    const result = await runCommerceAgent('product_discovery', {
      researchQuestion: 'Find five products with demand evidence',
      geography: 'South Africa',
      sources: [
        {
          title: 'Demand source',
          url: 'https://research.test/demand',
          snippet: 'South African households show demand for practical consumer goods.',
          query: 'South Africa consumer demand',
          retrievedAt: new Date().toISOString(),
        },
      ],
    });
    assert.equal(result.status, 'succeeded');
    assert.equal(result.payload.catalogueCreationRequested, true);
    assert.ok(Array.isArray(result.payload.productCandidates));
    assert.equal(result.payload.productCandidates.length, 5);
  } finally {
    globalThis.fetch = originalFetch;
    if (priorEnv.groqKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = priorEnv.groqKey;
    if (priorEnv.groqModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = priorEnv.groqModel;
  }
});

test('Amazon agent checks local product completeness without claiming public verification', async () => {
  const result = await runCommerceAgent('amazon_preparation', {
    researchQuestion: 'Prepare an approved product page',
    geography: 'South Africa',
    product: {
      name: 'Family travel organiser',
      description: 'A practical organiser for family travel.',
      publicProductUrl: 'https://zarhorizon.example/products/travel-organiser',
      specifications: { material: 'cotton' },
      variants: [{ size: 'One size' }],
      imageRightsStatus: 'authorized',
    },
  });
  assert.equal(result.status, 'succeeded');
  assert.equal(result.payload.ready, true);
  assert.match(result.limitations[0], /public page/);
});

test('performance agent records deterministic variances without claiming model training', async () => {
  const result = await runCommerceAgent('performance_intelligence', {
    researchQuestion: 'Compare results',
    geography: 'South Africa',
    actualPerformance: {
      expectedContributionZar: 100,
      actualContributionZar: 80,
      expectedUnits: 10,
      actualUnits: 8,
    },
  });
  assert.equal(result.payload.contributionVarianceZar, -20);
  assert.equal(result.payload.unitVariance, -2);
  assert.match(result.limitations[0], /does not train/);
});
