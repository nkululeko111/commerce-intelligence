import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scoreOpportunity } from './opportunity.ts';

const evidence = [
  {
    id: 'demand',
    evidenceType: 'demand',
    confidence: 90,
    verificationStatus: 'verified',
  },
  {
    id: 'customer',
    evidenceType: 'customer_need',
    confidence: 85,
    verificationStatus: 'verified',
  },
  {
    id: 'competitor',
    evidenceType: 'competitor',
    confidence: 90,
    verificationStatus: 'verified',
  },
  {
    id: 'retail',
    evidenceType: 'retail_price',
    confidence: 80,
    verificationStatus: 'verified',
  },
  {
    id: 'supplier',
    evidenceType: 'supplier',
    confidence: 90,
    verificationStatus: 'verified',
  },
];

test('requires verified sourcing, market evidence and positive margin to recommend launch', () => {
  const result = scoreOpportunity({
    evidence,
    hasVerifiedSupplierQuote: true,
    contributionMargin: 0.25,
    contributionProfitZar: 150,
    competitionPressure: 'low',
    competitionReviewNote: 'Direct competitors are limited in the researched category.',
  });
  assert.equal(result.recommendation, 'launch_first');
  assert.equal(result.evidenceIds.length, 5);
  assert.ok(result.score >= 65);
});

test('does not turn unverified or incomplete evidence into a launch recommendation', () => {
  const result = scoreOpportunity({
    evidence: evidence.map((item) => ({ ...item, verificationStatus: 'unverified' })),
    hasVerifiedSupplierQuote: false,
    contributionMargin: 0.4,
    contributionProfitZar: 200,
  });
  assert.notEqual(result.recommendation, 'launch_first');
  assert.ok(result.rationale.some((item) => item.includes('verified supplier quote')));
  assert.ok(result.rationale.some((item) => item.includes('competition pressure')));
});

test('rejects negative unit economics and monitors when evidence is absent', () => {
  assert.equal(
    scoreOpportunity({
      evidence,
      hasVerifiedSupplierQuote: true,
      contributionMargin: -0.02,
      contributionProfitZar: -5,
    }).recommendation,
    'reject',
  );
  assert.equal(
    scoreOpportunity({
      evidence: [],
      hasVerifiedSupplierQuote: false,
      contributionMargin: null,
      contributionProfitZar: null,
    }).recommendation,
    'monitor',
  );
});

test('marks a positively viable opportunity for seasonal preparation when timing is known', () => {
  const result = scoreOpportunity({
    evidence: [
      ...evidence,
      {
        id: 'season',
        evidenceType: 'seasonal',
        confidence: 90,
        verificationStatus: 'verified',
      },
    ],
    hasVerifiedSupplierQuote: false,
    contributionMargin: 0.18,
    contributionProfitZar: 100,
    seasonStartDate: '2027-03-01',
    today: '2026-12-09',
  });
  assert.equal(result.recommendation, 'prepare_for_upcoming_season');
});
