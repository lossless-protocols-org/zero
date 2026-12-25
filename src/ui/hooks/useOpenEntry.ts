import {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {getRuleById} from '../../data/services/recurringService';
import {getExpenseById} from '../../data/services/expenseService';
import {getIncomeById} from '../../data/services/incomeService';
import {appendErrorLog} from '../../platform/errorLog';
import {navigate} from '../../platform/navigationUtils';
import {useDialog} from '../context/DialogContext';
import {useProFeature} from './useProFeature';

/**
 * Opening an entry to edit it (3.0, P9). An entry a recurring rule made asks
 * first, with Pro: "change just this entry, or the recurring entry it came
 * from?", with its own Cancel. Cancel or a stray tap on the backdrop opens
 * nothing, so nothing about the rule changes by accident (F11). The recurring entry opens the
 * rule's form with this entry, which then changes with the rule, and so do
 * the ones after it (REC-1). Without Pro, or for an entry
 * entered by hand, or one whose rule is gone, it opens the entry directly.
 */
export const useOpenEntry = () => {
  const {t} = useTranslation();
  const {showChoice} = useDialog();
  const pro = useProFeature('recurring');

  const openRuleOr = useCallback(
    async (recurringId: string | null | undefined, entryId: string, openEntry: () => void) => {
      if (!pro || !recurringId) {
        openEntry();
        return;
      }
      try {
        if ((await getRuleById(recurringId)) === null) {
          openEntry();
          return;
        }
      } catch (error) {
        appendErrorLog(error, false);
        openEntry();
        return;
      }
      const choice = await showChoice({
        type: 'info',
        message: t('recurring.editWhich'),
        options: [
          {key: 'entry', label: t('recurring.editThis')},
          {key: 'rule', label: t('recurring.editRule')},
        ],
        cancelLabel: t('common.cancel'),
      });
      // Cancel and a dismiss (backdrop, back) open nothing: neither is a choice (X1, F11).
      if (choice === 'rule') {
        navigate('RuleFormScreen', {ruleId: recurringId, fromEntryId: entryId});
      } else if (choice === 'entry') {
        openEntry();
      }
    },
    [pro, showChoice, t],
  );

  const openExpense = useCallback(
    (expense: {id: string; recurringId?: string | null}) =>
      openRuleOr(expense.recurringId, expense.id, () => navigate('UpdateTransactionScreen', {expenseId: expense.id})),
    [openRuleOr],
  );
  const openIncome = useCallback(
    (income: {id: string; recurringId?: string | null}) =>
      openRuleOr(income.recurringId, income.id, () => navigate('UpdateIncomeScreen', {incomeId: income.id})),
    [openRuleOr],
  );

  /**
   * The same, from a list that knows only the entry's id (an account's screen, F136): its rule is read
   * first. Without Pro nothing is read and the entry opens at once; a read that fails opens it too.
   */
  const openById = useCallback(
    async (entryId: string, readRule: (id: string) => Promise<string | null>, openEntry: () => void) => {
      if (!pro) {
        openEntry();
        return;
      }
      let recurringId: string | null = null;
      try {
        recurringId = await readRule(entryId);
      } catch (error) {
        appendErrorLog(error, false);
      }
      await openRuleOr(recurringId, entryId, openEntry);
    },
    [pro, openRuleOr],
  );
  const openExpenseById = useCallback(
    (expenseId: string) =>
      openById(
        expenseId,
        async id => (await getExpenseById(id))?.recurringId ?? null,
        () => navigate('UpdateTransactionScreen', {expenseId}),
      ),
    [openById],
  );
  const openIncomeById = useCallback(
    (incomeId: string) =>
      openById(
        incomeId,
        async id => (await getIncomeById(id))?.recurringId ?? null,
        () => navigate('UpdateIncomeScreen', {incomeId}),
      ),
    [openById],
  );

  return {openExpense, openIncome, openExpenseById, openIncomeById, showsRepeat: pro};
};
