import { NextResponse } from 'next/server';
import {
  calculateFinancialScenarios,
  calculateUnitEconomics,
  type FinanceInputs,
} from '@/lib/commerce-intelligence/finance';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type JsonRecord = Record<string, unknown>;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function missingSchema(error: { code?: string; message?: string }) {
  return (
    ['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205'].includes(error.code || '') ||
    /relation .* does not exist|column .* does not exist|could not find the function/i.test(
      error.message || '',
    )
  );
}

function requiredNumber(record: JsonRecord, name: string, minimum = 0, maximum = 1_000_000_000) {
  const value = record[name];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be a number between ${minimum} and ${maximum}.`);
  }
  return value;
}

function requiredBoolean(record: JsonRecord, name: string) {
  const value = record[name];
  if (typeof value !== 'boolean') throw new Error(`${name} must be specified as true or false.`);
  return value;
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase)
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  let body: unknown;
  let formSubmission = false;
  try {
    if (request.headers.get('content-type')?.includes('application/json')) {
      body = await request.json();
    } else {
      formSubmission = true;
      const form = await request.formData();
      const value = (name: string) => {
        const field = form.get(name);
        return typeof field === 'string' ? field.trim() : '';
      };
      const numeric = (name: string, percent = false) => {
        const field = value(name);
        if (!field) return undefined;
        const parsed = Number(field);
        return percent ? parsed / 100 : parsed;
      };
      const boolean = (name: string) => {
        const field = value(name);
        if (field === 'true') return true;
        if (field === 'false') return false;
        return undefined;
      };
      body = {
        productId: value('productId'),
        supplierOfferId: value('supplierOfferId') || undefined,
        supplierCost: numeric('supplierCost'),
        supplierCurrency: value('supplierCurrency'),
        exchangeRateZarPerUnit: numeric('exchangeRateZarPerUnit'),
        sellingPriceZar: numeric('sellingPriceZar'),
        vatRegistered: boolean('vatRegistered'),
        importVatRecoverable: boolean('importVatRecoverable'),
        sellingPriceIncludesVat: boolean('sellingPriceIncludesVat'),
        customsDutyRate: numeric('customsDutyPercent', true),
        vatRate: numeric('vatRatePercent', true),
        targetContributionMargin: numeric('targetContributionMarginPercent', true),
        shippingAllocationUnits: numeric('shippingAllocationUnits'),
        costs: {
          internationalShippingZar: numeric('internationalShippingZar'),
          insuranceZar: numeric('insuranceZar'),
          clearingZar: numeric('clearingZar'),
          localTransportZar: numeric('localTransportZar'),
          packagingZar: numeric('packagingZar'),
          fulfilmentZar: numeric('fulfilmentZar'),
          otherVariableCostZar: numeric('otherVariableCostZar'),
        },
        rates: {
          marketplaceFeeRate: numeric('marketplaceFeePercent', true),
          advertisingRate: numeric('advertisingPercent', true),
          returnsRate: numeric('returnsPercent', true),
        },
      };
    }
  } catch {
    return NextResponse.json({ error: 'Request must contain valid JSON or form data.' }, { status: 400 });
  }
  if (!isRecord(body) || typeof body.productId !== 'string' || !uuidPattern.test(body.productId)) {
    return NextResponse.json({ error: 'A valid productId is required.' }, { status: 400 });
  }

  const productColumns = 'id,name,selling_price_zar,acquisition_cost,acquisition_currency';
  const { data: product, error: productError } = await supabase
    .from('commerce_products')
    .select(productColumns)
    .eq('id', body.productId)
    .eq('owner_id', user.id)
    .maybeSingle();
  if (productError) {
    return NextResponse.json(
      {
        error: missingSchema(productError)
          ? 'Apply the commerce catalogue foundation migration before calculating product economics.'
          : 'Product economics could not be loaded.',
      },
      { status: missingSchema(productError) ? 409 : 503 },
    );
  }
  if (!product) return NextResponse.json({ error: 'Product not found.' }, { status: 404 });

  const offerId = body.supplierOfferId;
  if (offerId !== undefined && (typeof offerId !== 'string' || !uuidPattern.test(offerId))) {
    return NextResponse.json({ error: 'supplierOfferId must be a valid UUID.' }, { status: 400 });
  }

  let offer: {
    id: string;
    currency: string;
    unit_price: number;
    shipping_cost: number | null;
    minimum_order_quantity: number | null;
    quote_valid_until: string | null;
    verification_status: string;
  } | null = null;
  if (typeof offerId === 'string') {
    const { data, error } = await supabase
      .from('commerce_supplier_offers')
      .select(
        'id,currency,unit_price,shipping_cost,minimum_order_quantity,quote_valid_until,verification_status',
      )
      .eq('id', offerId)
      .eq('product_id', product.id)
      .eq('owner_id', user.id)
      .maybeSingle();
    if (error) {
      return NextResponse.json(
        {
          error: missingSchema(error)
            ? 'Apply the commerce catalogue foundation migration before using supplier quote history.'
            : 'Supplier quote could not be loaded.',
        },
        { status: missingSchema(error) ? 409 : 503 },
      );
    }
    if (!data) return NextResponse.json({ error: 'Supplier quote not found.' }, { status: 404 });
    offer = data;
  }

  const costs = isRecord(body.costs) ? body.costs : null;
  const rates = isRecord(body.rates) ? body.rates : null;
  if (!costs || !rates) {
    return NextResponse.json(
      { error: 'Provide explicit per-unit cost assumptions and sales-channel fee rates.' },
      { status: 400 },
    );
  }

  let inputs: FinanceInputs;
  let shippingAllocationAssumption: string | null = null;
  try {
    const supplierCurrency =
      offer?.currency ||
      (typeof body.supplierCurrency === 'string' ? body.supplierCurrency.toUpperCase() : '') ||
      product.acquisition_currency;
    const supplierCost =
      offer?.unit_price ??
      (body.supplierCost !== undefined
        ? requiredNumber(body, 'supplierCost')
        : product.acquisition_cost !== null
          ? Number(product.acquisition_cost)
          : requiredNumber(body, 'supplierCost'));
    const exchangeRateZarPerUnit =
      supplierCurrency === 'ZAR' ? 1 : requiredNumber(body, 'exchangeRateZarPerUnit', 0.000001);
    let internationalShippingZar: number;
    if (typeof costs.internationalShippingZar === 'number') {
      internationalShippingZar = requiredNumber(costs, 'internationalShippingZar');
    } else if (offer?.shipping_cost !== null && offer?.shipping_cost !== undefined) {
      const allocationUnits =
        typeof body.shippingAllocationUnits === 'number'
          ? requiredNumber(body, 'shippingAllocationUnits', 1, 2_147_483_647)
          : offer.minimum_order_quantity;
      if (!allocationUnits || !Number.isSafeInteger(allocationUnits)) {
        throw new Error(
          'Specify shippingAllocationUnits or a quote minimum order quantity to allocate quoted freight per unit.',
        );
      }
      internationalShippingZar =
        (Number(offer.shipping_cost) / allocationUnits) * exchangeRateZarPerUnit;
      shippingAllocationAssumption = `Quoted shipping was divided by ${allocationUnits} units and converted at the supplied exchange rate.`;
    } else {
      throw new Error('costs.internationalShippingZar is required when the quote has no shipping cost.');
    }

    const vatRegistered = requiredBoolean(body, 'vatRegistered');
    const importVatRecoverable = requiredBoolean(body, 'importVatRecoverable');
    if (!vatRegistered && importVatRecoverable) {
      throw new Error('Import VAT cannot be marked recoverable when vatRegistered is false.');
    }
    const sellingPriceZar =
      body.sellingPriceZar === undefined
        ? product.selling_price_zar === null
          ? requiredNumber(body, 'sellingPriceZar')
          : Number(product.selling_price_zar)
        : requiredNumber(body, 'sellingPriceZar');

    inputs = {
      supplierCost,
      supplierCurrency,
      exchangeRateZarPerUnit,
      internationalShipping: internationalShippingZar,
      insurance: requiredNumber(costs, 'insuranceZar'),
      customsDutyRate: requiredNumber(body, 'customsDutyRate', 0, 1),
      vatRate: requiredNumber(body, 'vatRate', 0, 0.9999),
      vatRegistered,
      importVatRecoverable,
      sellingPriceZar,
      sellingPriceIncludesVat: requiredBoolean(body, 'sellingPriceIncludesVat'),
      clearing: requiredNumber(costs, 'clearingZar'),
      localTransport: requiredNumber(costs, 'localTransportZar'),
      packaging: requiredNumber(costs, 'packagingZar'),
      fulfilment: requiredNumber(costs, 'fulfilmentZar'),
      marketplaceFeeRate: requiredNumber(rates, 'marketplaceFeeRate', 0, 1),
      advertisingRate: requiredNumber(rates, 'advertisingRate', 0, 1),
      returnsRate: requiredNumber(rates, 'returnsRate', 0, 1),
      otherVariableCost: requiredNumber(costs, 'otherVariableCostZar'),
      targetContributionMargin:
        body.targetContributionMargin === undefined
          ? 0.2
          : requiredNumber(body, 'targetContributionMargin', 0, 0.9999),
    };
    if (inputs.sellingPriceZar <= 0) {
      throw new Error('sellingPriceZar must be greater than zero.');
    }
    calculateUnitEconomics(inputs);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Financial assumptions are invalid.' },
      { status: 400 },
    );
  }

  const scenarios = calculateFinancialScenarios(inputs);
  const expected = scenarios.find((scenario) => scenario.name === 'expected');
  if (!expected) return NextResponse.json({ error: 'Expected scenario was not calculated.' }, { status: 500 });

  const quoteIsCurrent =
    offer?.quote_valid_until === null ||
    offer?.quote_valid_until === undefined ||
    offer.quote_valid_until >= new Date().toISOString().slice(0, 10);
  const quoteVerificationStatus = offer
    ? offer.verification_status === 'verified' && quoteIsCurrent
      ? 'verified'
      : 'unverified'
    : 'estimate';
  const assumptions = [
    offer
      ? `Supplier cost came from a ${quoteVerificationStatus} supplier quote; quote status is not independently verified by this calculation.`
      : 'Supplier cost is a product cost or manual estimate, not a verified supplier quotation.',
    supplierCurrencyForAssumption(inputs),
    'Foreign-exchange rate is supplied by the owner; no live exchange-rate source was queried.',
    'Import VAT base is calculated as customs value plus duty plus clearing.',
    'Conservative and optimistic scenario multipliers are planning assumptions, not market observations.',
    `Target contribution margin: ${inputs.targetContributionMargin}.`,
    ...(shippingAllocationAssumption ? [shippingAllocationAssumption] : []),
  ];

  const profitEstimate = {
    selling_price_zar: inputs.sellingPriceZar,
    supplier_cost_zar: expected.economics.supplierCostZar,
    inbound_cost_zar: Math.max(
      0,
      expected.economics.landedCostZar -
        expected.economics.supplierCostZar -
        inputs.packaging,
    ),
    packaging_zar: inputs.packaging,
    fulfilment_zar: inputs.fulfilment,
    marketplace_fees_zar: expected.economics.marketplaceFeesZar,
    other_variable_cost_zar:
      expected.economics.advertisingZar +
      expected.economics.returnsAllowanceZar +
      inputs.otherVariableCost,
    contribution_zar: expected.economics.contributionProfitZar,
    contribution_margin: expected.economics.contributionMargin ?? 0,
    assumptions: assumptions.join(' '),
  };
  const { data: scenarioId, error: saveError } = await supabase.rpc(
    'save_commerce_financial_scenario',
    {
      p_scenario: {
        owner_id: user.id,
        product_id: product.id,
        supplier_offer_id: offer?.id || null,
        quote_verification_status: quoteVerificationStatus,
        inputs,
        scenarios,
        assumptions,
      },
      p_profit_estimate: profitEstimate,
    },
  );
  if (saveError) {
    return NextResponse.json(
      {
        error: missingSchema(saveError)
          ? 'Apply the commerce decision-engine migration before saving financial scenarios.'
          : 'Financial scenario could not be saved.',
      },
      { status: missingSchema(saveError) ? 409 : 503 },
    );
  }

  if (formSubmission) {
    return NextResponse.redirect(
      new URL(`/commerce-intelligence/products/${product.id}?financial=calculated`, request.url),
      303,
    );
  }
  return NextResponse.json({
    scenarioId,
    productId: product.id,
    quoteVerificationStatus,
    assumptions,
    scenarios,
  });
}

function supplierCurrencyForAssumption(inputs: FinanceInputs) {
  return `Supplier currency: ${inputs.supplierCurrency}; ZAR conversion rate: ${inputs.exchangeRateZarPerUnit}.`;
}
