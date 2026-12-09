import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWeeklyCommerceReport, formatWeeklyCommerceReport } from './reports.ts';

test('weekly reports group only source-indexed findings and retain their citations', () => {
  const report = buildWeeklyCommerceReport({
    generatedAt: '2026-12-10T06:00:00.000Z',
    researchQuestion: 'Identify customer needs in family travel products',
    geography: 'South Africa',
    executiveSummary: 'A source indicates a possible customer need.',
    limitations: ['Search evidence is unverified.'],
    failedAgents: [],
    sources: [
      {
        title: 'Customer review sample',
        url: 'https://research.test/reviews',
        snippet: 'Public review evidence.',
        content: 'Retrieved page content.',
        query: 'family travel product customer needs',
        retrievedAt: '2026-12-10T06:00:00.000Z',
        provider: 'tavily',
        retrievalType: 'extracted',
      },
    ],
    agents: [
      {
        agentName: 'customer_intelligence',
        status: 'succeeded',
        summary: 'A public review describes a customer frustration.',
        findings: [
          {
            sourceIndex: 0,
            claim: 'Customers report difficulty organizing family travel items.',
            evidenceType: 'customer_need',
            confidence: 60,
          },
          {
            sourceIndex: 2,
            claim: 'This invalid source index must not appear.',
            evidenceType: 'demand',
            confidence: 90,
          },
        ],
        limitations: [],
        payload: {},
        provider: 'groq',
        model: 'test-model',
        inputTokens: 10,
        outputTokens: 12,
      },
    ],
  });

  assert.equal(report.customerEvidence.length, 1);
  assert.equal(report.customerEvidence[0].source?.url, 'https://research.test/reviews');
  assert.equal(report.supplierFindings.length, 0);
  assert.match(formatWeeklyCommerceReport(report), /https:\/\/research\.test\/reviews/);
  assert.match(formatWeeklyCommerceReport(report), /Search evidence is unverified/);
});
