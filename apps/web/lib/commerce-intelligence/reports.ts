import type { CommerceAgentName, CommerceAgentOutput } from './agents.ts';
import type { ResearchFinding, ResearchSource } from './research.ts';

type ReportFinding = ResearchFinding & {
  agentName: CommerceAgentName;
  source: { title: string; url: string; retrievedAt: string } | null;
};

export type WeeklyCommerceReport = {
  reportType: 'weekly_commerce_intelligence';
  generatedAt: string;
  researchQuestion: string;
  geography: string;
  executiveSummary: string;
  productOpportunities: Array<{
    agentName: CommerceAgentName;
    summary: string;
    proposals: CommerceAgentOutput['payload'];
  }>;
  customerEvidence: ReportFinding[];
  competitorAndRetailFindings: ReportFinding[];
  supplierFindings: ReportFinding[];
  financialScenarios: CommerceAgentOutput | null;
  seasonalFindings: ReportFinding[];
  risks: string[];
  missingInformation: string[];
  recommendedNextActions: Array<{
    agentName: CommerceAgentName;
    summary: string;
    details: CommerceAgentOutput['payload'];
  }>;
  sourceList: Array<{ title: string; url: string; retrievedAt: string }>;
  specialistResults: CommerceAgentOutput[];
};

function mapFinding(
  agentName: CommerceAgentName,
  finding: ResearchFinding,
  sources: ResearchSource[],
): ReportFinding {
  const source = sources[finding.sourceIndex];
  return {
    ...finding,
    agentName,
    source: source
      ? { title: source.title, url: source.url, retrievedAt: source.retrievedAt }
      : null,
  };
}

export function buildWeeklyCommerceReport(input: {
  generatedAt: string;
  researchQuestion: string;
  geography: string;
  executiveSummary: string;
  limitations: string[];
  failedAgents: string[];
  agents: CommerceAgentOutput[];
  sources: ResearchSource[];
}): WeeklyCommerceReport {
  const findings = input.agents.flatMap((agent) =>
    agent.findings
      .filter((finding) => finding.sourceIndex >= 0 && finding.sourceIndex < input.sources.length)
      .map((finding) => mapFinding(agent.agentName, finding, input.sources)),
  );
  const innovationAgents = new Set<CommerceAgentName>([
    'market_intelligence',
    'product_discovery',
    'product_innovation',
  ]);
  const opportunities = input.agents
    .filter((agent) => innovationAgents.has(agent.agentName))
    .map((agent) => ({
      agentName: agent.agentName,
      summary: agent.summary,
      proposals: agent.payload,
    }));
  const financialScenarios =
    input.agents.find((agent) => agent.agentName === 'financial_intelligence') || null;
  const risks = [
    ...new Set([
      ...input.limitations,
      ...input.agents.flatMap((agent) => agent.limitations),
      ...input.failedAgents,
      'Research observations remain unverified until an owner reviews the source.',
      'Supplier discovery leads are not verified quotations; sourcing comparisons require recorded supplier offers.',
    ]),
  ];
  const missingInformation = [
    ...new Set(
      input.agents
        .filter((agent) => agent.status === 'requires_input')
        .flatMap((agent) => agent.limitations),
    ),
  ];
  const recommendedNextActions = input.agents
    .filter(
      (agent) => agent.agentName === 'merchandising' || agent.agentName === 'amazon_preparation',
    )
    .map((agent) => ({
      agentName: agent.agentName,
      summary: agent.summary,
      details: agent.payload,
    }));

  return {
    reportType: 'weekly_commerce_intelligence',
    generatedAt: input.generatedAt,
    researchQuestion: input.researchQuestion,
    geography: input.geography,
    executiveSummary: input.executiveSummary,
    productOpportunities: opportunities,
    customerEvidence: findings.filter(
      (finding) => finding.evidenceType === 'customer_need' || finding.evidenceType === 'demand',
    ),
    competitorAndRetailFindings: findings.filter(
      (finding) => finding.evidenceType === 'competitor' || finding.evidenceType === 'retail_price',
    ),
    supplierFindings: findings.filter((finding) => finding.evidenceType === 'supplier'),
    financialScenarios,
    seasonalFindings: findings.filter((finding) => finding.evidenceType === 'seasonal'),
    risks,
    missingInformation,
    recommendedNextActions,
    sourceList: input.sources.map(({ title, url, retrievedAt }) => ({ title, url, retrievedAt })),
    specialistResults: input.agents,
  };
}

function formatFindings(findings: ReportFinding[]) {
  if (findings.length === 0) return 'None recorded.';
  return findings
    .map((finding) => {
      const citation = finding.source ? ` (${finding.source.url})` : '';
      return `- ${finding.claim} [${finding.evidenceType}; confidence ${finding.confidence}%]${citation}`;
    })
    .join('\n');
}

export function formatWeeklyCommerceReport(report: WeeklyCommerceReport) {
  const opportunities =
    report.productOpportunities.length === 0
      ? 'None recorded.'
      : report.productOpportunities
          .map((item) => `- ${item.agentName}: ${item.summary}`)
          .join('\n');
  const suppliers = formatFindings(report.supplierFindings);
  const competitors = formatFindings(report.competitorAndRetailFindings);
  const customers = formatFindings(report.customerEvidence);
  const seasonal = formatFindings(report.seasonalFindings);
  const financial = report.financialScenarios
    ? `${report.financialScenarios.summary}\n${JSON.stringify(report.financialScenarios.payload, null, 2)}`
    : 'No financial scenario output recorded.';
  const nextActions =
    report.recommendedNextActions
      .map(
        (action) =>
          `- ${action.agentName}: ${action.summary}\n  Details: ${JSON.stringify(action.details)}`,
      )
      .join('\n') || 'No actions were recorded.';
  const risks = report.risks.map((risk) => `- ${risk}`).join('\n') || 'None recorded.';
  const missing =
    report.missingInformation.map((item) => `- ${item}`).join('\n') || 'None recorded.';
  const sources =
    report.sourceList.map((source) => `- ${source.title}: ${source.url}`).join('\n') ||
    'No sources were retained.';

  return [
    'ZAR HORIZON WEEKLY COMMERCE INTELLIGENCE REPORT',
    `Generated: ${report.generatedAt}`,
    `Geography: ${report.geography}`,
    `Research question: ${report.researchQuestion}`,
    '',
    'EXECUTIVE SUMMARY',
    report.executiveSummary,
    '',
    'PRODUCT OPPORTUNITIES',
    opportunities,
    '',
    'CUSTOMER EVIDENCE',
    customers,
    '',
    'COMPETITOR AND RETAIL FINDINGS',
    competitors,
    '',
    'SUPPLIER FINDINGS',
    suppliers,
    '',
    'FINANCIAL SCENARIOS',
    financial,
    '',
    'SEASONAL OPPORTUNITIES',
    seasonal,
    '',
    'RISKS',
    risks,
    '',
    'MISSING INFORMATION',
    missing,
    '',
    'RECOMMENDED NEXT ACTIONS',
    nextActions,
    '',
    'SOURCES',
    sources,
  ].join('\n');
}
