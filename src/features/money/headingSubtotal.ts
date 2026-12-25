import type {TFunction} from 'i18next';
import type {Parts} from '../../domain/positions';
import {fromMoneyUnits} from '../../domain/money';
import {formatBalance} from '../../ui/accountWords';
import type {ThemeColors} from '../../ui/hooks/useThemeColors';

/** A heading's subtotal as drawn: its words and, when it has one direction, its colour role. */
export interface HeadingSubtotal {
  text: string;
  color?: string;
}

/**
 * A heading's subtotal (thesis S5; design audit 2026-12 NEW-5): one figure
 * when its rows all stand one way, both parts when they have both signs, so
 * a net never hides what sits under it. Money reads its parts as above and
 * below zero; Debts in owing words ("you owe ₹1,500 · owed to you ₹700").
 * `parts` in exact units.
 */
export const headingSubtotalOf = (
  side: 'held' | 'owed',
  parts: Parts,
  t: TFunction,
  formatAmount: (amount: number) => string,
  colors: Pick<ThemeColors, 'owed' | 'positive'>,
): HeadingSubtotal => {
  const above = fromMoneyUnits(parts.above);
  const below = fromMoneyUnits(parts.below);
  if (side === 'held') {
    if (parts.above !== 0 && parts.below !== 0) {
      return {text: t('accounts.partsLine', {above: formatAmount(above), below: formatBalance(formatAmount, below)})};
    }
    return parts.below !== 0
      ? {text: formatBalance(formatAmount, below), color: colors.owed}
      : {text: formatAmount(above)};
  }
  if (parts.above !== 0 && parts.below !== 0) {
    return {text: t('accounts.owedParts', {owe: formatAmount(-below), owed: formatAmount(above)})};
  }
  if (parts.below !== 0) {
    return {text: t('accounts.youOweLower', {amount: formatAmount(-below)}), color: colors.owed};
  }
  if (parts.above !== 0) {
    return {text: t('debtsTab.owedToYouLower', {amount: formatAmount(above)}), color: colors.positive};
  }
  return {text: formatAmount(0)};
};
