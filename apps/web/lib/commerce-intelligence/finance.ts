export type FinanceInputs = {
  supplierCost: number;
  supplierCurrency: string;
  exchangeRateZarPerUnit: number;
  internationalShipping: number;
  insurance: number;
  customsDutyRate: number;
  vatRate: number;
  vatRegistered: boolean;
  importVatRecoverable: boolean;
  sellingPriceZar: number;
  sellingPriceIncludesVat: boolean;
  clearing: number;
  localTransport: number;
  packaging: number;
  fulfilment: number;
  marketplaceFeeRate: number;
  advertisingRate: number;
  returnsRate: number;
  otherVariableCost: number;
  targetContributionMargin: number;
};

export type UnitEconomics = {
  supplierCostZar: number;
  customsValueZar: number;
  customsDutyZar: number;
  importVatZar: number;
  landedCostZar: number;
  netSalesZar: number;
  outputVatZar: number;
  marketplaceFeesZar: number;
  advertisingZar: number;
  returnsAllowanceZar: number;
  grossProfitZar: number;
  contributionProfitZar: number;
  contributionMargin: number | null;
  breakEvenPriceZar: number | null;
  suggestedSellingPriceZar: number | null;
  roiPercent: number | null;
};

export type FinancialScenario = {
  name: 'conservative' | 'expected' | 'optimistic';
  assumptions: string[];
  economics: UnitEconomics;
};

export function isFinanceInputs(value: unknown): value is FinanceInputs {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<FinanceInputs>;
  const numericFields: Array<keyof FinanceInputs> = [
    'supplierCost',
    'exchangeRateZarPerUnit',
    'internationalShipping',
    'insurance',
    'customsDutyRate',
    'vatRate',
    'sellingPriceZar',
    'clearing',
    'localTransport',
    'packaging',
    'fulfilment',
    'marketplaceFeeRate',
    'advertisingRate',
    'returnsRate',
    'otherVariableCost',
    'targetContributionMargin',
  ];
  return (
    typeof candidate.supplierCurrency === 'string' &&
    typeof candidate.vatRegistered === 'boolean' &&
    typeof candidate.importVatRecoverable === 'boolean' &&
    typeof candidate.sellingPriceIncludesVat === 'boolean' &&
    numericFields.every((field) => {
      const fieldValue = candidate[field];
      return typeof fieldValue === 'number' && Number.isFinite(fieldValue);
    })
  );
}

type ScenarioAdjustment = {
  supplierCostMultiplier: number;
  shippingCostMultiplier: number;
  sellingPriceMultiplier: number;
};

const scenarioAdjustments: Record<FinancialScenario['name'], ScenarioAdjustment> = {
  conservative: {
    supplierCostMultiplier: 1.1,
    shippingCostMultiplier: 1.15,
    sellingPriceMultiplier: 0.9,
  },
  expected: {
    supplierCostMultiplier: 1,
    shippingCostMultiplier: 1,
    sellingPriceMultiplier: 1,
  },
  optimistic: {
    supplierCostMultiplier: 0.95,
    shippingCostMultiplier: 0.95,
    sellingPriceMultiplier: 1.1,
  },
};

function assertFiniteNonNegative(name: string, value: number) {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a finite, non-negative number.`);
  }
}

function assertRate(name: string, value: number, allowOne = true) {
  const maximum = allowOne ? 1 : 0.9999;
  if (!Number.isFinite(value) || value < 0 || value > maximum) {
    throw new Error(`${name} must be between 0 and ${maximum}.`);
  }
}

function validateInputs(inputs: FinanceInputs) {
  for (const [name, value] of Object.entries({
    supplierCost: inputs.supplierCost,
    internationalShipping: inputs.internationalShipping,
    insurance: inputs.insurance,
    clearing: inputs.clearing,
    localTransport: inputs.localTransport,
    packaging: inputs.packaging,
    fulfilment: inputs.fulfilment,
    otherVariableCost: inputs.otherVariableCost,
    sellingPriceZar: inputs.sellingPriceZar,
  })) {
    assertFiniteNonNegative(name, value);
  }

  if (!Number.isFinite(inputs.exchangeRateZarPerUnit) || inputs.exchangeRateZarPerUnit <= 0) {
    throw new Error('exchangeRateZarPerUnit must be greater than zero.');
  }
  if (!/^[A-Z]{3}$/.test(inputs.supplierCurrency)) {
    throw new Error('supplierCurrency must be an uppercase three-letter code.');
  }
  if (inputs.supplierCurrency === 'ZAR' && inputs.exchangeRateZarPerUnit !== 1) {
    throw new Error('ZAR supplier costs must use an exchange rate of 1.');
  }
  assertRate('customsDutyRate', inputs.customsDutyRate);
  assertRate('vatRate', inputs.vatRate, false);
  assertRate('marketplaceFeeRate', inputs.marketplaceFeeRate);
  assertRate('advertisingRate', inputs.advertisingRate);
  assertRate('returnsRate', inputs.returnsRate);
  assertRate('targetContributionMargin', inputs.targetContributionMargin, false);
}

function round(value: number, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function calculateUnitEconomics(inputs: FinanceInputs): UnitEconomics {
  validateInputs(inputs);

  const supplierCostZar = inputs.supplierCost * inputs.exchangeRateZarPerUnit;
  const customsValueZar = supplierCostZar + inputs.internationalShipping + inputs.insurance;
  const customsDutyZar = customsValueZar * inputs.customsDutyRate;
  const importVatBaseZar = customsValueZar + customsDutyZar + inputs.clearing;
  const importVatZar = importVatBaseZar * inputs.vatRate;
  const recoverableImportVat =
    inputs.vatRegistered && inputs.importVatRecoverable ? importVatZar : 0;
  const landedCostZar =
    supplierCostZar +
    inputs.internationalShipping +
    inputs.insurance +
    customsDutyZar +
    inputs.clearing +
    inputs.localTransport +
    inputs.packaging +
    importVatZar -
    recoverableImportVat;
  const netSalesZar =
    inputs.vatRegistered && inputs.sellingPriceIncludesVat
      ? inputs.sellingPriceZar / (1 + inputs.vatRate)
      : inputs.sellingPriceZar;
  const outputVatZar = inputs.vatRegistered ? inputs.sellingPriceZar - netSalesZar : 0;
  const marketplaceFeesZar = inputs.sellingPriceZar * inputs.marketplaceFeeRate;
  const advertisingZar = inputs.sellingPriceZar * inputs.advertisingRate;
  const returnsAllowanceZar = inputs.sellingPriceZar * inputs.returnsRate;
  const variableCostRate = inputs.marketplaceFeeRate + inputs.advertisingRate + inputs.returnsRate;
  const fixedVariableCostsZar = landedCostZar + inputs.fulfilment + inputs.otherVariableCost;
  const contributionProfitZar =
    netSalesZar -
    marketplaceFeesZar -
    advertisingZar -
    returnsAllowanceZar -
    inputs.fulfilment -
    inputs.otherVariableCost -
    landedCostZar;
  const revenuePerGrossPrice =
    inputs.vatRegistered && inputs.sellingPriceIncludesVat ? 1 / (1 + inputs.vatRate) : 1;
  const breakEvenDenominator = revenuePerGrossPrice - variableCostRate;
  const targetMarginDenominator =
    revenuePerGrossPrice * (1 - inputs.targetContributionMargin) - variableCostRate;
  const breakEvenPriceZar =
    breakEvenDenominator > 0 ? fixedVariableCostsZar / breakEvenDenominator : null;
  const suggestedSellingPriceZar =
    targetMarginDenominator > 0 ? fixedVariableCostsZar / targetMarginDenominator : null;

  return {
    supplierCostZar: round(supplierCostZar),
    customsValueZar: round(customsValueZar),
    customsDutyZar: round(customsDutyZar),
    importVatZar: round(importVatZar),
    landedCostZar: round(landedCostZar),
    netSalesZar: round(netSalesZar),
    outputVatZar: round(outputVatZar),
    marketplaceFeesZar: round(marketplaceFeesZar),
    advertisingZar: round(advertisingZar),
    returnsAllowanceZar: round(returnsAllowanceZar),
    grossProfitZar: round(netSalesZar - landedCostZar),
    contributionProfitZar: round(contributionProfitZar),
    contributionMargin: netSalesZar > 0 ? round(contributionProfitZar / netSalesZar, 4) : null,
    breakEvenPriceZar: breakEvenPriceZar === null ? null : round(breakEvenPriceZar),
    suggestedSellingPriceZar:
      suggestedSellingPriceZar === null ? null : round(suggestedSellingPriceZar),
    roiPercent: landedCostZar > 0 ? round((contributionProfitZar / landedCostZar) * 100) : null,
  };
}

export function calculateFinancialScenarios(inputs: FinanceInputs): FinancialScenario[] {
  validateInputs(inputs);
  return (Object.keys(scenarioAdjustments) as FinancialScenario['name'][]).map((name) => {
    const adjustment = scenarioAdjustments[name];
    const scenarioInputs: FinanceInputs = {
      ...inputs,
      supplierCost: inputs.supplierCost * adjustment.supplierCostMultiplier,
      internationalShipping: inputs.internationalShipping * adjustment.shippingCostMultiplier,
      sellingPriceZar: inputs.sellingPriceZar * adjustment.sellingPriceMultiplier,
    };
    const assumptions = [
      `Supplier cost multiplier: ${adjustment.supplierCostMultiplier}.`,
      `International shipping multiplier: ${adjustment.shippingCostMultiplier}.`,
      `Selling price multiplier: ${adjustment.sellingPriceMultiplier}.`,
      'Scenario multipliers are planning assumptions, not supplier quotes or market observations.',
    ];
    return { name, assumptions, economics: calculateUnitEconomics(scenarioInputs) };
  });
}
