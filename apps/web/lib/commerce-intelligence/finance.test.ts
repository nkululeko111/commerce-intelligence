import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateFinancialScenarios, calculateUnitEconomics } from './finance.ts';

const inputs = {
  supplierCost: 10,
  supplierCurrency: 'USD',
  exchangeRateZarPerUnit: 18,
  internationalShipping: 20,
  insurance: 2,
  customsDutyRate: 0.1,
  vatRate: 0.15,
  vatRegistered: true,
  importVatRecoverable: true,
  sellingPriceZar: 500,
  sellingPriceIncludesVat: true,
  clearing: 5,
  localTransport: 10,
  packaging: 3,
  fulfilment: 10,
  marketplaceFeeRate: 0.15,
  advertisingRate: 0.05,
  returnsRate: 0.02,
  otherVariableCost: 2,
  targetContributionMargin: 0.2,
};

test('calculates auditable landed cost, VAT, contribution and price thresholds', () => {
  const result = calculateUnitEconomics(inputs);

  assert.equal(result.supplierCostZar, 180);
  assert.equal(result.customsDutyZar, 20.2);
  assert.equal(result.importVatZar, 34.08);
  assert.equal(result.landedCostZar, 240.2);
  assert.equal(result.netSalesZar, 434.78);
  assert.equal(result.contributionProfitZar, 72.58);
  assert.equal(result.contributionMargin, 0.1669);
  assert.equal(result.breakEvenPriceZar, 388.26);
  assert.equal(result.suggestedSellingPriceZar, 530.22);
  assert.equal(result.roiPercent, 30.22);
});

test('does not treat unrecoverable import VAT as a recoverable cost', () => {
  const result = calculateUnitEconomics({ ...inputs, importVatRecoverable: false });
  assert.equal(result.landedCostZar, 274.28);
  assert.equal(result.contributionProfitZar, 38.5);
});

test('produces labelled conservative, expected and optimistic scenarios', () => {
  const scenarios = calculateFinancialScenarios(inputs);
  assert.deepEqual(
    scenarios.map(({ name }) => name),
    ['conservative', 'expected', 'optimistic'],
  );
  assert.ok(scenarios[0].assumptions.length > 0);
  assert.ok(scenarios[0].economics.contributionProfitZar < scenarios[1].economics.contributionProfitZar);
  assert.ok(scenarios[2].economics.contributionProfitZar > scenarios[1].economics.contributionProfitZar);
});

test('rejects invalid exchange rates and percentage assumptions', () => {
  assert.throws(() => calculateUnitEconomics({ ...inputs, exchangeRateZarPerUnit: 0 }));
  assert.throws(() => calculateUnitEconomics({ ...inputs, marketplaceFeeRate: 1.1 }));
});
