/**
 * A category's share of a period's spending, by the one rule Reports and its
 * PDFs both use (audit 2026-11-29 M10). The whole is the positive slices: a
 * category below zero (refunds past its spending, thesis §19 G16) has no
 * wedge and no share, and does not shrink the whole, so shares never pass
 * 100%. A share under one percent is "under one", never "0%" and never
 * rounded up to "1%" (REP-2).
 */
export type CategoryShare = {kind: 'none'} | {kind: 'underOne'} | {kind: 'percent'; percent: number};

/** What shares are of: the sum of the positive slices. */
export const shareBase = (values: readonly number[]): number =>
  values.reduce((sum, value) => (value > 0 ? sum + value : sum), 0);

export const categoryShare = (value: number, base: number): CategoryShare => {
  if (value <= 0 || base <= 0) {
    return {kind: 'none'};
  }
  const share = (value / base) * 100;
  return share < 1 ? {kind: 'underOne'} : {kind: 'percent', percent: Math.round(share)};
};
