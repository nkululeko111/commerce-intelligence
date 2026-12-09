export type OpportunityEvidence = {
  id: string;
  evidenceType: string;
  confidence: number | null;
  verificationStatus: string;
  observedAt?: string;
};

export type VerifiedRetailPriceObservation = {
  id: string;
  retailerName: string;
  sourceUrl: string;
  currency: string;
  price: number;
  observedAt: string;
};

export type OpportunityScoreInput = {
  evidence: OpportunityEvidence[];
  verifiedRetailPriceObservations?: VerifiedRetailPriceObservation[];
  hasVerifiedSupplierQuote: boolean;
  contributionMargin: number | null;
  contributionProfitZar: number | null;
  competitionPressure?: 'low' | 'moderate' | 'high' | 'unknown';
  competitionReviewNote?: string;
  seasonStartDate?: string | null;
  today?: string;
};

export type OpportunityScore = {
  score: number;
  confidence: number;
  recommendation:
    'launch_first' | 'investigate_further' | 'prepare_for_upcoming_season' | 'monitor' | 'reject';
  scoreBreakdown: Record<string, number>;
  rationale: string[];
  evidenceIds: string[];
};

const categoryWeights = {
  demand: 20,
  customer_need: 20,
  competitor_context: 10,
  retail_price_context: 10,
  supplier: 15,
  seasonal: 5,
} as const;

function verificationWeight(status: string) {
  if (status === 'verified') return 1;
  if (status === 'review_required') return 0.6;
  return 0.35;
}

function confidenceValue(value: number | null) {
  return value !== null && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
}

function isRecentEvidence(date: string | undefined, today: string) {
  if (!date) return false;
  const observed = Date.parse(date);
  const current = Date.parse(`${today}T23:59:59.999Z`);
  const ageDays = (current - observed) / 86_400_000;
  return Number.isFinite(ageDays) && ageDays >= 0 && ageDays <= 30;
}

function evidenceScore(evidence: OpportunityEvidence[], types: string[], maximum: number) {
  const relevant = evidence.filter((item) => types.includes(item.evidenceType));
  const weightedStrength = relevant.reduce(
    (total, item) =>
      total +
      (confidenceValue(item.confidence) / 100) * verificationWeight(item.verificationStatus),
    0,
  );
  return Math.round(maximum * Math.min(1, weightedStrength));
}

function isUpcomingSeason(startDate: string | null | undefined, today: string) {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return false;
  const start = Date.parse(`${startDate}T00:00:00.000Z`);
  const current = Date.parse(`${today}T00:00:00.000Z`);
  const daysUntil = (start - current) / 86_400_000;
  return Number.isFinite(daysUntil) && daysUntil >= 0 && daysUntil <= 180;
}

export function scoreOpportunity(input: OpportunityScoreInput): OpportunityScore {
  const evidence = input.evidence;
  const evidenceIds = evidence.map(({ id }) => id);
  const today = input.today || new Date().toISOString().slice(0, 10);
  const recentRetailEvidence = evidence.filter(
    (item) =>
      item.evidenceType === 'retail_price' &&
      item.verificationStatus === 'verified' &&
      isRecentEvidence(item.observedAt, today),
  );
  const verifiedDemandOrNeed = evidence.some(
    (item) =>
      ['demand', 'trend', 'customer_need'].includes(item.evidenceType) &&
      item.verificationStatus === 'verified',
  );
  const verifiedRetailPrice =
    recentRetailEvidence.length > 0 || (input.verifiedRetailPriceObservations?.length ?? 0) > 0;
  const verifiedCompetitorContext = evidence.some(
    (item) => item.evidenceType === 'competitor' && item.verificationStatus === 'verified',
  );
  const hasFinancialAssessment =
    input.contributionMargin !== null && input.contributionProfitZar !== null;
  const competitionPressure = input.competitionPressure || 'unknown';
  const competitionRiskPenalty = {
    low: 0,
    moderate: 5,
    high: 15,
    unknown: 10,
  }[competitionPressure];
  const financeScore =
    input.contributionMargin === null || input.contributionMargin <= 0
      ? 0
      : Math.round(20 * Math.min(1, input.contributionMargin / 0.3));
  const scoreBreakdown = {
    demand: evidenceScore(evidence, ['demand', 'trend'], categoryWeights.demand),
    customerNeed: evidenceScore(evidence, ['customer_need'], categoryWeights.customer_need),
    competitorContext: evidenceScore(evidence, ['competitor'], categoryWeights.competitor_context),
    retailPriceContext: Math.max(
      evidenceScore(recentRetailEvidence, ['retail_price'], categoryWeights.retail_price_context),
      Math.round(
        categoryWeights.retail_price_context *
          Math.min(1, (input.verifiedRetailPriceObservations?.length ?? 0) / 3),
      ),
    ),
    sourcing: evidenceScore(evidence, ['supplier'], categoryWeights.supplier),
    seasonality: evidenceScore(evidence, ['seasonal'], categoryWeights.seasonal),
    financialViability: financeScore,
    competitionRiskPenalty,
  };
  const score = Math.max(
    0,
    Math.min(
      100,
      Object.entries(scoreBreakdown).reduce(
        (total, [key, value]) => total + (key === 'competitionRiskPenalty' ? -value : value),
        0,
      ),
    ),
  );
  const confidenceEvidence = evidence.filter(
    (item) => item.evidenceType !== 'retail_price' || isRecentEvidence(item.observedAt, today),
  );
  const trustAdjustedConfidence =
    confidenceEvidence.length === 0
      ? 0
      : Math.round(
          confidenceEvidence.reduce(
            (total, item) =>
              total +
              confidenceValue(item.confidence) * verificationWeight(item.verificationStatus),
            0,
          ) / confidenceEvidence.length,
        );
  const rationale: string[] = [
    `Evidence coverage score: ${score}/100; this is a decision-support score, not a sales forecast.`,
    `Competition pressure was assessed as ${competitionPressure} by the owner; this is not a measured market statistic.`,
  ];
  for (const observation of input.verifiedRetailPriceObservations ?? []) {
    rationale.push(
      `Owner-verified retailer price: ${observation.retailerName} ${observation.currency} ${observation.price.toFixed(2)}; observed ${observation.observedAt}; source ${observation.sourceUrl}.`,
    );
  }

  let recommendation: OpportunityScore['recommendation'];
  if (
    input.contributionProfitZar !== null &&
    input.contributionMargin !== null &&
    (input.contributionProfitZar <= 0 || input.contributionMargin <= 0)
  ) {
    recommendation = 'reject';
    rationale.push('The supplied unit economics show zero or negative contribution.');
  } else if (
    hasFinancialAssessment &&
    input.contributionProfitZar! > 0 &&
    input.contributionMargin! >= 0.2 &&
    input.hasVerifiedSupplierQuote &&
    verifiedDemandOrNeed &&
    verifiedCompetitorContext &&
    verifiedRetailPrice &&
    competitionPressure !== 'unknown' &&
    competitionPressure !== 'high' &&
    Boolean(input.competitionReviewNote?.trim()) &&
    score >= 65
  ) {
    recommendation = 'launch_first';
    rationale.push(
      'Positive contribution, a current verified quote from an owner-qualified supplier, and verified demand, competitor-context, and recent retail-price evidence meet the evidence gate.',
    );
    rationale.push(`Owner competition review: ${input.competitionReviewNote!.trim()}`);
  } else if (
    hasFinancialAssessment &&
    input.contributionProfitZar! > 0 &&
    evidence.some((item) => item.evidenceType === 'seasonal') &&
    isUpcomingSeason(input.seasonStartDate, today)
  ) {
    recommendation = 'prepare_for_upcoming_season';
    rationale.push(
      'A dated seasonal event and positive unit economics support preparation; confirm sourcing and demand before committing.',
    );
  } else if (evidence.length > 0 || hasFinancialAssessment) {
    recommendation = 'investigate_further';
    rationale.push(
      'At least one required evidence or commercial input is still unverified or missing.',
    );
    if (!input.hasVerifiedSupplierQuote)
      rationale.push('A current verified quote from an owner-qualified supplier is missing.');
    if (!verifiedDemandOrNeed)
      rationale.push('Verified demand or customer-need evidence is missing.');
    if (!verifiedCompetitorContext)
      rationale.push('Verified competitor-context evidence is missing.');
    if (!verifiedRetailPrice)
      rationale.push('A recent verified retail price observation is missing.');
    if (competitionPressure === 'unknown')
      rationale.push('Owner-reviewed competition pressure is missing.');
    if (competitionPressure === 'high')
      rationale.push(
        'High owner-assessed competition pressure blocks an immediate launch recommendation.',
      );
    if (!hasFinancialAssessment) rationale.push('A financial scenario is missing.');
  } else {
    recommendation = 'monitor';
    rationale.push('There is not enough evidence or commercial input to assess this opportunity.');
  }

  return {
    score,
    confidence: trustAdjustedConfidence,
    recommendation,
    scoreBreakdown,
    rationale,
    evidenceIds,
  };
}
