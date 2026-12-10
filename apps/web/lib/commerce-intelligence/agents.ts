import { calculateFinancialScenarios, type FinanceInputs } from './finance.ts';
import { analyzeCommerceSources, type ResearchFinding, type ResearchSource } from './research.ts';

export type AgentJson =
  string | number | boolean | null | { [key: string]: AgentJson } | AgentJson[];

export const commerceAgentDefinitions = [
  {
    name: 'market_intelligence',
    kind: 'research',
    focus: 'Identify evidence-backed category trends, market context, and geographic differences.',
  },
  {
    name: 'product_discovery',
    kind: 'research',
    focus:
      'Identify candidate products and customer problems, without treating popularity as proof of demand.',
  },
  {
    name: 'customer_intelligence',
    kind: 'research',
    focus: 'Find customer needs, complaints, purchase motivations, and unmet requirements.',
  },
  {
    name: 'competitor_intelligence',
    kind: 'research',
    focus: 'Identify competitor products, positioning, and evidence of competitive pressure.',
  },
  {
    name: 'retail_price_intelligence',
    kind: 'research',
    focus:
      'Extract only explicit public retail-price observations with source and geography context.',
  },
  {
    name: 'supplier_discovery',
    kind: 'research',
    focus:
      'Identify potential suppliers and sourcing leads; distinguish a public listing from a verified supplier quotation.',
  },
  {
    name: 'product_innovation',
    kind: 'research',
    focus:
      'Identify evidence-backed product gaps and differentiation opportunities; flag unverified and intellectual-property risks.',
  },
  {
    name: 'seasonal_intelligence',
    kind: 'research',
    focus:
      'Identify dated seasonal events and preparation signals; do not infer demand without evidence.',
  },
  {
    name: 'financial_intelligence',
    kind: 'financial',
    focus:
      'Calculate deterministic unit economics and scenarios only from supplied numeric inputs.',
  },
  {
    name: 'merchandising',
    kind: 'research',
    focus:
      'Synthesize sourced product and customer findings into cautious merchandising and bundle considerations.',
  },
  {
    name: 'amazon_preparation',
    kind: 'amazon',
    focus: 'Check product-page readiness and rights metadata; never publish or submit listings.',
  },
  {
    name: 'performance_intelligence',
    kind: 'performance',
    focus:
      'Compare recorded actual business results against prior assumptions; do not claim model training.',
  },
] as const;

export type CommerceAgentName = (typeof commerceAgentDefinitions)[number]['name'];
export type ResearchAgentName = Extract<
  (typeof commerceAgentDefinitions)[number],
  { kind: 'research' }
>['name'];

export type AgentProductContext = {
  name: string;
  description: string | null;
  publicProductUrl: string | null;
  specifications: Record<string, unknown> | null;
  variants: unknown[] | null;
  imageRightsStatus: string | null;
};

export type CommerceAgentContext = {
  researchQuestion: string;
  geography: string;
  sources?: ResearchSource[];
  chiefFindings?: ResearchFinding[];
  priorAgentResults?: Array<{
    agentName: string;
    summary: string;
    findings: ResearchFinding[];
  }>;
  product?: AgentProductContext | null;
  financeInputs?: FinanceInputs;
  actualPerformance?: {
    expectedContributionZar: number;
    actualContributionZar: number;
    expectedUnits: number;
    actualUnits: number;
  };
};

export type CommerceAgentOutput = {
  agentName: CommerceAgentName;
  status: 'succeeded' | 'requires_input';
  summary: string;
  findings: ResearchFinding[];
  limitations: string[];
  payload: Record<string, AgentJson>;
  provider: string | null;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
};

function agentOutput(
  agentName: CommerceAgentName,
  result: Omit<CommerceAgentOutput, 'agentName'>,
): CommerceAgentOutput {
  return { agentName, ...result };
}

function emptyUsage() {
  return { provider: null, model: null, inputTokens: 0, outputTokens: 0 };
}

function runFinancialAgent(context: CommerceAgentContext): CommerceAgentOutput {
  if (!context.financeInputs) {
    return agentOutput('financial_intelligence', {
      status: 'requires_input',
      summary:
        'Financial calculations were not run because required cost and pricing inputs are missing.',
      findings: [],
      limitations: [
        'Provide an exchange rate, costs, selling price, tax assumptions, and channel fees.',
      ],
      payload: { missingInputs: ['financeInputs'] },
      ...emptyUsage(),
    });
  }
  const scenarios = calculateFinancialScenarios(context.financeInputs);
  return agentOutput('financial_intelligence', {
    status: 'succeeded',
    summary: 'Deterministic unit economics were calculated from the supplied assumptions.',
    findings: [],
    limitations: [
      'Scenario multipliers are planning assumptions, not quotes or verified market prices.',
    ],
    payload: { scenarios },
    ...emptyUsage(),
  });
}

function runAmazonPreparationAgent(context: CommerceAgentContext): CommerceAgentOutput {
  const product = context.product;
  if (!product) {
    return agentOutput('amazon_preparation', {
      status: 'requires_input',
      summary: 'A product must be selected before public product-page readiness can be checked.',
      findings: [],
      limitations: ['No product was linked to this research job.'],
      payload: { ready: false, missing: ['product'] },
      ...emptyUsage(),
    });
  }

  const missing: string[] = [];
  if (!product.publicProductUrl) missing.push('public product page URL');
  if (!product.description?.trim()) missing.push('accurate product description');
  if (!product.specifications || Object.keys(product.specifications).length === 0)
    missing.push('product specifications');
  if (!product.variants || product.variants.length === 0) missing.push('variation details');
  if (product.imageRightsStatus !== 'authorized') missing.push('confirmed image rights');
  return agentOutput('amazon_preparation', {
    status: missing.length === 0 ? 'succeeded' : 'requires_input',
    summary:
      missing.length === 0
        ? 'Product metadata meets the local completeness checklist; public accessibility and listing approval remain unverified.'
        : 'Amazon URL-based listing preparation is blocked by incomplete product-page metadata.',
    findings: [],
    limitations: [
      'This check does not publish to Amazon or verify the public page; owner review remains required.',
    ],
    payload: { ready: missing.length === 0, missing },
    ...emptyUsage(),
  });
}

function runPerformanceAgent(context: CommerceAgentContext): CommerceAgentOutput {
  const actual = context.actualPerformance;
  if (!actual) {
    return agentOutput('performance_intelligence', {
      status: 'requires_input',
      summary: 'No recorded actual performance was supplied for comparison.',
      findings: [],
      limitations: [
        'Historical sales, returns, and actual costs are not available in this job context.',
      ],
      payload: { comparisonAvailable: false },
      ...emptyUsage(),
    });
  }
  const values = Object.values(actual);
  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error('Actual performance inputs must be finite, non-negative numbers.');
  }
  return agentOutput('performance_intelligence', {
    status: 'succeeded',
    summary: 'Actual contribution and units were compared with the supplied expectations.',
    findings: [],
    limitations: ['This comparison records variance only and does not train or modify an LLM.'],
    payload: {
      contributionVarianceZar: actual.actualContributionZar - actual.expectedContributionZar,
      unitVariance: actual.actualUnits - actual.expectedUnits,
      expectedContributionZar: actual.expectedContributionZar,
      actualContributionZar: actual.actualContributionZar,
      expectedUnits: actual.expectedUnits,
      actualUnits: actual.actualUnits,
    },
    ...emptyUsage(),
  });
}

export async function runCommerceAgent(
  agentName: CommerceAgentName,
  context: CommerceAgentContext,
): Promise<CommerceAgentOutput> {
  const definition = commerceAgentDefinitions.find((agent) => agent.name === agentName);
  if (!definition) throw new Error(`Unknown commerce agent: ${agentName}`);

  if (definition.kind === 'financial') return runFinancialAgent(context);
  if (definition.kind === 'amazon') return runAmazonPreparationAgent(context);
  if (definition.kind === 'performance') return runPerformanceAgent(context);
  if (!context.sources?.length) {
    throw new Error(`${agentName} needs source evidence from the Chief research workflow.`);
  }

  const analysis = await analyzeCommerceSources({
    researchQuestion: context.researchQuestion,
    geography: context.geography,
    sources: context.sources,
    agentName,
    focus: definition.focus,
    chiefFindings: context.chiefFindings,
    priorAgentResults: context.priorAgentResults,
    specialtyOutput:
      agentName === 'product_discovery'
        ? {
            productCandidates: [
              {
                name: 'evidence-backed product name',
                category: 'product category',
                targetAudience: 'supported target customer segment',
                rationale: 'why this product appears to have demand and what evidence supports it',
                sourceIndexes: [0],
                confidence: 75,
              },
              {
                name: 'second evidence-backed product name',
                category: 'product category',
                targetAudience: 'supported target customer segment',
                rationale: 'why this product appears to have demand and what evidence supports it',
                sourceIndexes: [0],
                confidence: 75,
              },
              {
                name: 'third evidence-backed product name',
                category: 'product category',
                targetAudience: 'supported target customer segment',
                rationale: 'why this product appears to have demand and what evidence supports it',
                sourceIndexes: [0],
                confidence: 75,
              },
              {
                name: 'fourth evidence-backed product name',
                category: 'product category',
                targetAudience: 'supported target customer segment',
                rationale: 'why this product appears to have demand and what evidence supports it',
                sourceIndexes: [0],
                confidence: 75,
              },
              {
                name: 'fifth evidence-backed product name',
                category: 'product category',
                targetAudience: 'supported target customer segment',
                rationale: 'why this product appears to have demand and what evidence supports it',
                sourceIndexes: [0],
                confidence: 75,
              },
            ],
          }
        : agentName === 'product_innovation'
          ? {
              concepts: [
                {
                  name: 'evidence-backed concept proposal',
                  customerProblem: 'supported customer problem or explicitly stated evidence gap',
                  targetAudience: 'supported audience or stated assumption',
                  differentiation: 'original differentiation proposal grounded in findings',
                  productionRequirements: ['sourcing or production requirement'],
                  ipRiskLevel: 'unknown',
                  ipRiskNotes: 'potential IP concern and need for specialist review',
                  sourceIndexes: [0],
                  confidence: 0,
                },
              ],
            }
          : agentName === 'merchandising'
            ? {
                merchandisingOptions: [
                  {
                    name: 'evidence-backed bundle or collection proposal',
                    targetCustomer: 'supported target customer',
                    includedItems: ['items explicitly supported or labelled as proposed'],
                    rationale: 'why the sourced customer need may support this grouping',
                    sourceIndexes: [0],
                    confidence: 0,
                  },
                ],
              }
            : undefined,
  });
  return agentOutput(agentName, {
    status: 'succeeded',
    summary: analysis.value.summary,
    findings: analysis.value.findings,
    limitations: analysis.value.limitations,
    payload: {
      evidenceBased: true,
      focus: definition.focus,
      ...(agentName === 'product_discovery'
        ? {
            productCandidates: analysis.value.productCandidates || [],
            catalogueCreationRequested: true,
          }
        : {}),
      ...(agentName === 'product_innovation'
        ? {
            concepts: analysis.value.concepts || [],
            conceptsAreProposals: true,
            ipReviewRequired: true,
          }
        : {}),
      ...(agentName === 'merchandising'
        ? { merchandisingOptions: analysis.value.merchandisingOptions || [] }
        : {}),
    },
    provider: analysis.provider,
    model: analysis.model,
    inputTokens: analysis.inputTokens,
    outputTokens: analysis.outputTokens,
  });
}
