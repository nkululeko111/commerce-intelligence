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
    observedAt: '2026-12-10T10:00:00.000Z',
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
    today: '2026-12-10',
    competitionPressure: 'low',
    competitionReviewNote: 'Direct competitors are limited in the researched category.',
  });
  assert.equal(result.recommendation, 'launch_first');
  assert.equal(result.evidenceIds.length, 5);
  assert.ok(result.score >= 65);
});

test('scores recent verified retailer observations and ignores stale retailer prices', () => {
  const recent = scoreOpportunity({
    evidence: evidence.filter((item) => item.evidenceType !== 'retail_price'),
    verifiedRetailPriceObservations: [
      {
        id: 'price-1',
        retailerName: 'Retailer',
        sourceUrl: 'https://retailer.example/product',
        currency: 'ZAR',
        price: 250,
        observedAt: '2026-12-10T10:00:00.000Z',
      },
    ],
    hasVerifiedSupplierQuote: true,
    contributionMargin: 0.25,
    contributionProfitZar: 150,
    competitionPressure: 'low',
    competitionReviewNote: 'Direct competitors are limited in the researched category.',
    today: '2026-12-10',
  });
  assert.equal(recent.recommendation, 'launch_first');
  assert.ok(recent.rationale.some((item) => item.includes('retailer.example/product')));

  const stale = scoreOpportunity({
    evidence: evidence.map((item) =>
      item.evidenceType === 'retail_price'
        ? { ...item, observedAt: '2026-10-01T10:00:00.000Z' }
        : item,
    ),
    hasVerifiedSupplierQuote: true,
    contributionMargin: 0.25,
    contributionProfitZar: 150,
    competitionPressure: 'low',
    competitionReviewNote: 'Direct competitors are limited in the researched category.',
    today: '2026-12-10',
  });
  assert.notEqual(stale.recommendation, 'launch_first');
});

test('does not turn unverified or incomplete evidence into a launch recommendation', () => {
  const result = scoreOpportunity({
    evidence: evidence.map((item) => ({ ...item, verificationStatus: 'unverified' })),
    hasVerifiedSupplierQuote: false,
    contributionMargin: 0.4,
    contributionProfitZar: 200,
  });
  assert.notEqual(result.recommendation, 'launch_first');
  assert.ok(result.rationale.some((item) => item.includes('owner-qualified supplier')));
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
