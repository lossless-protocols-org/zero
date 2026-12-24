import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {TFunction} from 'i18next';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../store/hooks';
import {selectUserId} from '../../store/slices/userIdSlice';
import {selectCategoryData, selectIncomeCategories} from '../../store/slices/categoryDataSlice';
import {
  getRules,
  payOccurrence,
  skipOccurrence,
  undoPaid,
  type PaidOccurrence,
  type RuleData,
} from '../../data/services/recurringService';
import type {Due} from '../../domain/commitments';
import {sideOfType} from '../../domain/accounts';
import {getAccounts} from '../../data/services/accountService';
import type {WatchedTable} from '../../data/services/tableChanges';
import {getISODateTime, shiftIsoDay} from '../../domain/dates';
import type {CategoryRef, IsoDay} from '../../domain/types';
import {displayAccountName, displayCategoryName} from '../../i18n/displayNames';
import {formatDisplayDate} from '../../platform/dateFormat';
import {appendErrorLog} from '../../platform/errorLog';
import {rerunProducers} from '../../pro/producers';
import {useDialog} from '../context/DialogContext';
import {useUndo} from '../context/UndoContext';
import {useFormatAmount} from './useFormatAmount';
import {useFreshWhileFocused, useToday} from './useFreshWhileFocused';

const TABLES: readonly WatchedTable[] = ['recurring_rules', 'accounts'];
const NO_RULES: readonly RuleData[] = [];

/**
 * What a move is called (P5-L4, D-J): into a card or a loan, "Pay <card> bill"; between held
 * accounts, "Move to <account>"; "Move" while its other end is not known. A move saved with no
 * name has no category to be called by, so this is also its title (audit 2026-12-24, B115).
 */
export const moveWords = (toAccount: string, paysBill: boolean, t: TFunction): string =>
  toAccount === ''
    ? t('recurring.kindMove')
    : paysBill
      ? t('recurring.payBill', {account: toAccount})
      : t('recurring.moveTo', {account: toAccount});

/**
 * What a reminder is called, as its row is: the rule's name, else its category (C30, F121), else,
 * for a move, where it goes (B115). The names are the stored ones, shown translated.
 */
export const reminderTitle = (
  item: {title: string; categoryName: string; target: string; toAccountName: string; paysDebt: boolean},
  t: TFunction,
): string =>
  item.title ||
  (item.target === 'transfer'
    ? moveWords(displayAccountName(item.toAccountName, t), item.paysDebt, t)
    : displayCategoryName(item.categoryName, t));

/** One occurrence still to come, with what a row needs to show it. */
export interface ComingUpRow<D extends Due = Due> {
  due: D;
  /** What the row is called: the rule's title, else its category (owner ruling C30) or, for a move, where it goes. */
  title: string;
  /** The rule's category as a row draws it; undefined for a move. */
  category: CategoryRef | undefined;
  /** The account it is paid from or comes into ('' when unknown). */
  account: string;
  /** A move's other end ('' for anything else). */
  toAccount: string;
  /** The move goes into a card or a loan: it pays that bill (P5-L4, D-J "Pay X bill"). */
  paysBill: boolean;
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
  const [owedIds, setOwedIds] = useState<ReadonlySet<string>>(new Set());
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
          setOwedIds(
            new Set(accounts.filter(account => sideOfType(account.type) === 'owed').map(account => account.id)),
          );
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
  /** A card or a loan: a move into it pays its bill (P5-L4). */
  const isOwedAccount = useCallback((accountId: string | null): boolean => owedIds.has(accountId ?? ''), [owedIds]);

  /** What a rule is called: its name, else its category (C30), else, for a move, where it goes (B115). */
  const titleOf = useCallback(
    (rule: Pick<RuleData, 'title' | 'target' | 'categoryId' | 'toAccountId'>): string =>
      rule.title ||
      (rule.target === 'transfer'
        ? moveWords(accountName(rule.toAccountId), isOwedAccount(rule.toAccountId), t)
        : (categoryOf(rule.categoryId)?.name ?? '')),
    [accountName, isOwedAccount, categoryOf, t],
  );

  const today = useToday();
  // Midnight with zero in front (B141): what the rules owe for the new day is made now, not only
  // when zero next leaves and returns. Not on opening: a start and a return already run the producers.
  const dayRef = useRef(today);
  useEffect(() => {
    if (dayRef.current === today) {
      return;
    }
    dayRef.current = today;
    if (enabled) {
      void rerunProducers(); // never rejects (reconcile), which also runs one pass at a time
    }
  }, [today, enabled]);
  const rows = useMemo((): Array<ComingUpRow<D>> => {
    const byId = new Map(rules.map(rule => [rule.id, rule]));
    const tomorrow = shiftIsoDay(today, 1);
    return due.map(item => {
      const rule = byId.get(item.ruleId);
      const category = rule && item.target !== 'transfer' ? categoryOf(rule.categoryId) : undefined;
      return {
        due: item,
        // C30 (F121): categoryOf's name is already the one shown (displayCategoryName).
        title: item.title || (rule ? titleOf(rule) : ''),
        category,
        account: rule ? accountName(rule.accountId) : '',
        toAccount: rule && item.target === 'transfer' ? accountName(rule.toAccountId) : '',
        paysBill: rule !== undefined && item.target === 'transfer' && isOwedAccount(rule.toAccountId),
        when:
          item.day === today
            ? t('recurring.whenTodayLower')
            : item.day === tomorrow
              ? t('recurring.whenTomorrowLower')
              : formatDisplayDate(item.day, 'dayMonth'),
        actionable: rule !== undefined && rule.nextIndex === item.index && item.amount !== null,
      };
    });
  }, [due, rules, categoryOf, accountName, isOwedAccount, titleOf, today, t]);

  return {rules, rows, categoryOf, accountName, isOwedAccount, titleOf};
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

  // R1, owner ruling D-N: Paid is a write, not a deferred delete, so its Undo reverses it (the
  // entry goes and the rule waits on this occurrence again).
  const {offer} = useUndo();
  const formatAmount = useFormatAmount();
  const paid = useCallback(
    async (row: ComingUpRow) => {
      let made: PaidOccurrence;
      try {
        // One instant: the entry's day and its time of day come from the same reading of the clock.
        const now = getISODateTime();
        // getISODateTime is local YYYY-MM-DDTHH:mm:ss: its first ten characters are the calendar day.
        made = await payOccurrence(row.due.ruleId, row.due.index, now.slice(0, 10) as IsoDay, now.slice(11));
        await rerunProducers();
      } catch (error) {
        await fail(error);
        return;
      }
      // A Paid row is actionable only with a fixed amount, so `amount` is a number here; 0 never shows.
      const named = {title: row.title, amount: formatAmount(row.due.amount ?? 0)};
      offer({
        message: t('recurring.paidUndo', named),
        undoLabel: t('recurring.undoPaying', named),
        announce: t('recurring.paidAnnounce', named),
        undo: async () => {
          await undoPaid(made);
          await rerunProducers();
        },
        onFailed: fail,
      });
    },
    [fail, offer, formatAmount, t],
  );

  const skip = useCallback(
    async (row: ComingUpRow) => {
      const confirmed = await showDialog({
        type: 'warning',
        message: t('recurring.skipConfirm', {title: row.title, date: formatDisplayDate(row.due.day, 'dayMonth')}),
        okLabel: t('recurring.skipOk'),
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
