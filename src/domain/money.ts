/**
 * Money is added at a fixed scale of 10⁴ (R10, schema v5): every ISO 4217
 * exponent is 0–3, so each amount is an exact integer at this scale and the
 * sum carries no binary-float drift (0.1 + 0.2 is 0.3 here). The scale is
 * fixed rather than the currency's own because changing the currency
 * relabels rows without converting them. One amount is at most 10¹¹ major
 * units (validationSchema) = 10¹⁵ units; a total is exact up to 2⁵³ ≈ 9×10¹⁵.
 */
const MONEY_SCALE = 10_000;

/** An amount as an exact integer of 10⁻⁴ units, for adding and comparing money. */
export const toMoneyUnits = (amount: number): number => Math.round(amount * MONEY_SCALE);

export const fromMoneyUnits = (units: number): number => units / MONEY_SCALE;

/** Sum of the `amount` field of every row, without float drift. The only way money is added. */
export const sumAmounts = (rows: ReadonlyArray<{amount: number}>): number =>
  fromMoneyUnits(rows.reduce((sum, row) => sum + toMoneyUnits(row.amount), 0));

/**
 * An amount shared out over `days`, rounded half away from zero at the
 * currency's `decimals` (F90, B16). Done in integers: the amount's money
 * units divided by days and by the scale left over, with the remainder
 * deciding the half, so 2,319.99 ÷ 6 is 386.67 (a float divide gives
 * 386.66499…, which a formatter prints as 386.66). No days gives 0.
 */
export const amountPerDay = (amount: number, days: number, decimals: number): number => {
  if (!(days >= 1)) {
    return 0;
  }
  const units = Math.abs(toMoneyUnits(amount));
  const places = Math.min(Math.max(Math.trunc(decimals), 0), 4);
  const divisor = Math.trunc(days) * 10 ** (4 - places);
  let whole = Math.floor(units / divisor);
  let rest = units - whole * divisor;
  // A float quotient can land one off near a whole number; the remainder puts it right.
  if (rest < 0) {
    whole -= 1;
    rest += divisor;
  } else if (rest >= divisor) {
    whole += 1;
    rest -= divisor;
  }
  const rounded = 2 * rest >= divisor ? whole + 1 : whole;
  const value = rounded / 10 ** places;
  return amount < 0 ? -value : value;
};
