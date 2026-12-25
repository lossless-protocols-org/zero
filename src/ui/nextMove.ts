import type {TFunction} from 'i18next';
import type {RuleData} from '../data/services/recurringService';
import {formatDisplayDate} from '../platform/dateFormat';

/** The soonest active move into an account (a card bill, a loan repayment); undefined when none repeats. */
export const nextMoveInto = (rules: readonly RuleData[], accountId: string): RuleData | undefined =>
  rules
    .filter(rule => rule.target === 'transfer' && rule.toAccountId === accountId && rule.nextRun !== null)
    .filter(rule => rule.status === 'active')
    .sort((a, b) => ((a.nextRun ?? '') < (b.nextRun ?? '') ? -1 : 1))[0];

/** The rule's next run is before today: nothing was paid when it was due. */
export const isOverdue = (rule: RuleData, today: string): boolean => (rule.nextRun ?? today) < today;

/**
 * "Bill ₹11,718 on 12 Dec", "Bill was due 20 Nov · needs you", "Repayment
 * ₹12,832 on 4 Dec": one rule's line, the same on a Debts row and under an
 * owed account's figure (design audit D15). `overdue: 'tag'` when the
 * caller shows "needs you" as its own chip (a Debts row, D11): the line
 * then only says when it was due.
 */
export const ruleLineOf = (
  rule: RuleData,
  isCard: boolean,
  today: string,
  t: TFunction,
  formatAmount: (amount: number) => string,
  overdue: 'words' | 'tag' = 'words',
): string => {
  const next = rule.nextRun ?? today;
  const date = formatDisplayDate(next, 'dayMonth');
  if (next < today) {
    if (overdue === 'tag') {
      return isCard ? t('debtsTab.billWasDue', {date}) : t('debtsTab.repaymentWasDue', {date});
    }
    return isCard ? t('debtsTab.billDue', {date}) : t('debtsTab.repaymentDue', {date});
  }
  if (rule.amount === null) {
    return isCard ? t('debtsTab.billVaries', {date}) : t('debtsTab.repaymentVaries', {date});
  }
  const amount = formatAmount(rule.amount);
  return isCard ? t('debtsTab.bill', {amount, date}) : t('debtsTab.repayment', {amount, date});
};
