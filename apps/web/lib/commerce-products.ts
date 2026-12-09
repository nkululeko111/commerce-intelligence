export type CommerceProfitEstimate = {
  calculated_at: string;
  contribution_margin: number;
  contribution_zar: number;
  supplier_cost_zar: number;
};

export function latestCommerceProfitEstimate(
  estimates: CommerceProfitEstimate[] | null | undefined,
) {
  return estimates?.reduce<CommerceProfitEstimate | undefined>(
    (latest, candidate) =>
      !latest || Date.parse(candidate.calculated_at) > Date.parse(latest.calculated_at)
        ? candidate
        : latest,
    undefined,
  );
}
