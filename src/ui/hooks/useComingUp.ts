import {useCallback, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../store/hooks';
import {selectUserId} from '../../store/slices/userIdSlice';
import {selectCategoryData, selectIncomeCategories} from '../../store/slices/categoryDataSlice';
import {getRules, payOccurrence, skipOccurrence, type RuleData} from '../../data/services/recurringService';
import type {Due} from '../../domain/commitments';
import {getAccounts} from '../../data/services/accountService';
import type {WatchedTable} from '../../data/services/tableChanges';
import {getISODateTime, shiftIsoDay, todayIsoDay} from '../../domain/dates';
import type {CategoryRef, IsoDay} from '../../domain/types';
import {displayAccountName, displayCategoryName} from '../../i18n/displayNames';
import {formatDisplayDate} from '../../platform/dateFormat';
import {appendErrorLog} from '../../platform/errorLog';
import {rerunProducers} from '../../pro/producers';
import {useDialog} from '../context/DialogContext';
import {useFreshWhileFocused} from './useFreshWhileFocused';

const TABLES: readonly WatchedTable[] = ['recurring_rules', 'accounts'];
const NO_RULES: readonly RuleData[] = [];

/** One occurrence still to come, with what a row needs to show it. */
export interface ComingUpRow<D extends Due = Due> {
  due: D;
  /** The rule's category as a row draws it; undefined for a move. */
  category: CategoryRef | undefined;
  /** The account it is paid from or comes into ('' when unknown). */
  account: string;
  /** A move's other end ('' for anything else). */
  toAccount: string;
  /** "tomorrow", "24 Nov". */
  when: string;
  /**
   * Paid and Skip apply: this is the occurrence its rule waits on next and
   * its amount is fixed (a varying one is entered on its day).
   */
  actionable: boolean;
}

/**
 * The words around recurring rules and what they still hold (canvas
 * 2026-11-21, boards a-home, a-comingup): every rule, account names, and
 * each occurrence as a row. Shared by Home's "Coming up" and the Coming up
 * screen. `enabled` false (no Pro) reads nothing.
 */
export const useComingUp = <D extends Due>(due: readonly D[], enabled: boolean) => {
  const {t} = useTranslation();
  const userId = useAppSelector(selectUserId);
  const expenseCategories = useAppSelector(selectCategoryData);
  const incomeCategories = useAppSelector(selectIncomeCategories);
  const [rules, setRules] = useState<readonly RuleData[]>(NO_RULES);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const request = useRef(0);

  const read = useCallback(() => {
    if (!enabled || !userId) {
      return;
    }
    const mine = ++request.current;
    Promise.all([getRules(userId), getAccounts(userId)])
      .then(([foundRules, accounts]) => {
        if (mine === request.current) {
          setRules(foundRules);
          setNames(new Map(accounts.map(account => [account.id, displayAccountName(account.name, t)])));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
  }, [enabled, userId, t]);
  useFreshWhileFocused(read, TABLES);

  const categoryOf = useCallback(
    (categoryId: string): CategoryRef | undefined => {
      const found =
        expenseCategories.find(category => category.id === categoryId) ??
        incomeCategories.find(category => category.id === categoryId);
      return found
        ? {id: found.id, name: displayCategoryName(found.name, t), icon: found.icon, color: found.color}
        : undefined;
    },
    [expenseCategories, incomeCategories, t],
  );
  const accountName = useCallback((accountId: string | null): string => names.get(accountId ?? '') ?? '', [names]);

  const today = todayIsoDay();
  const rows = useMemo((): Array<ComingUpRow<D>> => {
    const byId = new Map(rules.map(rule => [rule.id, rule]));
    const tomorrow = shiftIsoDay(today, 1);
    return due.map(item => {
      const rule = byId.get(item.ruleId);
      return {
        due: item,
        category: rule && item.target !== 'transfer' ? categoryOf(rule.categoryId) : undefined,
        account: rule ? accountName(rule.accountId) : '',
        toAccount: rule && item.target === 'transfer' ? accountName(rule.toAccountId) : '',
        when:
          item.day === today
            ? t('recurring.whenTodayLower')
            : item.day === tomorrow
              ? t('recurring.whenTomorrowLower')
              : formatDisplayDate(item.day, 'dayMonth'),
        actionable: rule !== undefined && rule.nextIndex === item.index && item.amount !== null,
      };
    });
  }, [due, rules, categoryOf, accountName, today, t]);

  return {rules, rows, categoryOf, accountName};
};

/**
 * Swipe on a coming-up row (board a-swipe): right is Paid, left is Skip.
 * Paid records the entry today, linked to the rule as the rule would have
 * made it on its day, and the rule moves past that occurrence, in one write
 * (a stale or "varies" occurrence is refused there); Skip moves past it and
 * records nothing (it asks first). Both run the producers, so reminders follow at once.
 */
export const useComingUpActions = () => {
  const {t} = useTranslation();
  const {showAlert, showDialog} = useDialog();

  const fail = useCallback(
    async (error: unknown) => {
      appendErrorLog(error, false);
      await showAlert({type: 'error', message: t('recurring.saveFailed')});
    },
    [showAlert, t],
  );

  const paid = useCallback(
    async (row: ComingUpRow) => {
      try {
        // One instant: the entry's day and its time of day come from the same reading of the clock.
        const now = getISODateTime();
        // getISODateTime is local YYYY-MM-DDTHH:mm:ss: its first ten characters are the calendar day.
        await payOccurrence(row.due.ruleId, row.due.index, now.slice(0, 10) as IsoDay, now.slice(11));
        await rerunProducers();
      } catch (error) {
        await fail(error);
      }
    },
    [fail],
  );

  const skip = useCallback(
    async (row: ComingUpRow) => {
      const confirmed = await showDialog({
        type: 'warning',
        message: t('recurring.skipConfirm', {title: row.due.title, date: formatDisplayDate(row.due.day, 'dayMonth')}),
      });
      if (!confirmed) {
        return;
      }
      try {
        await skipOccurrence(row.due.ruleId, row.due.index);
        await rerunProducers();
      } catch (error) {
        await fail(error);
      }
    },
    [showDialog, t, fail],
  );

  return {paid, skip};
};
