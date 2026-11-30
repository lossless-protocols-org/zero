import {useCallback, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {useAppDispatch, useAppSelector} from '../../../../store/hooks';
import {selectUserId} from '../../../../store/slices/userIdSlice';
import {fetchDebtors, selectDebtorData} from '../../../../store/slices/debtorDataSlice';
import {fetchAllDebts, selectAllDebts} from '../../../../store/slices/debtDataSlice';
import {getRules, type RuleData} from '../../../../data/services/recurringService';
import type {AccountBalance} from '../../../../data/services/netWorthService';
import type {WatchedTable} from '../../../../data/services/tableChanges';
import {useFreshWhileFocused} from '../../../../ui/hooks/useFreshWhileFocused';
import {useNetWorth} from '../../../../ui/hooks/useNetWorth';
import {useProFeature} from '../../../../ui/hooks/useProFeature';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {isListed} from '../../../../ui/molecules/AccountSections';
import {headingOf} from '../../../../ui/accountWords';
import {displayAccountName, displayDebtAccountName} from '../../../../i18n/displayNames';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {appendErrorLog} from '../../../../platform/errorLog';
import {accountKindKey, cleanAccountKind, sideOfType} from '../../../../domain/accounts';
import {isBorrowType} from '../../../../domain/debtType';
import {fromMoneyUnits, toMoneyUnits} from '../../../../domain/money';
import {partsOf} from '../../../../domain/positions';
import {toDayKey, todayIsoDay} from '../../../../domain/dates';

/** One row on Debts: an owed account (Pro) or a person. `balance` as the thesis signs it: above zero, owed to you. */
export interface DebtsRow {
  key: string;
  kind: 'account' | 'person';
  id: string;
  name: string;
  icon: string;
  color: string;
  balance: number;
  /** The quiet line under the name (board a-debts). */
  subtitle: string;
  /** Pro: the account itself, for its swipe actions. */
  account?: AccountBalance;
  /** A person: how many rows stand with them. */
  entries: number;
}

/** One of the owner's headings with its rows, and the two parts of its subtotal in units (thesis S5). */
export interface DebtsHeading {
  key: string;
  label: string;
  rows: DebtsRow[];
  above: number;
  below: number;
  accountIds: string[];
  debtorIds: string[];
}

const RULE_TABLES: readonly WatchedTable[] = ['recurring_rules', 'accounts'];
const NO_RULES: readonly RuleData[] = [];

/** The soonest active move into an account (a card bill, an EMI); undefined when none repeats. */
const nextMoveInto = (rules: readonly RuleData[], accountId: string): RuleData | undefined =>
  rules
    .filter(rule => rule.target === 'transfer' && rule.toAccountId === accountId && rule.nextRun !== null)
    .filter(rule => rule.status === 'active')
    .sort((a, b) => ((a.nextRun ?? '') < (b.nextRun ?? '') ? -1 : 1))[0];

/** "Bill ₹11,718 on 12 Dec", "Bill was due 20 Nov · needs you", "EMI ₹12,832 on 4 Dec". */
const ruleLineOf = (
  rule: RuleData,
  isCard: boolean,
  today: string,
  t: TFunction,
  formatAmount: (amount: number) => string,
): string => {
  const next = rule.nextRun ?? today;
  const date = formatDisplayDate(next, 'dayMonth');
  if (next < today) {
    return isCard ? t('debtsTab.billDue', {date}) : t('debtsTab.emiDue', {date});
  }
  if (rule.amount === null) {
    return isCard ? t('debtsTab.billVaries', {date}) : t('debtsTab.emiVaries', {date});
  }
  const amount = formatAmount(rule.amount);
  return isCard ? t('debtsTab.bill', {amount, date}) : t('debtsTab.emi', {amount, date});
};

/** The row's line, led by which way the money is owed, so the direction is not told by colour alone. */
const withDirection = (balance: number, line: string, t: TFunction): string =>
  balance > 0 ? t('debtsTab.rowOwesYou', {line}) : t('debtsTab.rowYouOwe', {line});

/**
 * The Debts tab (boards a-debts, a-free-debts): every owed account (Pro)
 * and every person, together under the owner's headings, each heading with
 * the two parts of its subtotal, and the two parts of the Owed figure
 * (thesis S5). An account heading comes first in the owner's account order,
 * then the people's headings as first seen. A closed account is listed while
 * it still owes or is owed something (isListed), so the rows add up to the
 * headings and the headings to Owed. Read on focus and after writes.
 */
export const useDebts = () => {
  const {t} = useTranslation();
  const dispatch = useAppDispatch();
  const formatAmount = useFormatAmount();
  const userId = useAppSelector(selectUserId);
  const debtors = useAppSelector(selectDebtorData);
  const allDebts = useAppSelector(selectAllDebts);
  const pro = useProFeature('accounts');
  const {worth} = useNetWorth(pro);
  const [rules, setRules] = useState<readonly RuleData[]>(NO_RULES);
  const request = useRef(0);

  useFreshWhileFocused(
    useCallback(() => {
      void dispatch(fetchDebtors());
      void dispatch(fetchAllDebts());
    }, [dispatch]),
    ['debts', 'debtors'],
  );
  useFreshWhileFocused(
    useCallback(() => {
      if (!pro || !userId) {
        return;
      }
      const mine = ++request.current;
      getRules(userId)
        .then(found => {
          if (mine === request.current) {
            setRules(found);
          }
        })
        .catch((error: unknown) => appendErrorLog(error, false));
    }, [pro, userId]),
    RULE_TABLES,
  );

  const today = todayIsoDay();

  const accountRows = useMemo((): Array<{heading: string; row: DebtsRow}> => {
    if (!pro || !worth) {
      return [];
    }
    return worth.accounts
      .filter(account => sideOfType(account.type) === 'owed' && isListed(account))
      .map(account => {
        const rule = nextMoveInto(rules, account.accountId);
        const subtitle = !account.active
          ? t('accounts.closed')
          : account.balance === 0
            ? t('debtsTab.nothingOwed')
            : withDirection(
                account.balance,
                rule
                  ? ruleLineOf(rule, account.type === 'card', today, t, formatAmount)
                  : account.anchorDate === null
                    ? t('accounts.neverChecked')
                    : t('accounts.checkedOn', {date: formatDisplayDate(account.anchorDate, 'dayMonth')}),
                t,
              );
        return {
          heading: headingOf(account, t),
          row: {
            key: `a:${account.accountId}`,
            kind: 'account',
            id: account.accountId,
            name: displayAccountName(account.name, t),
            icon: account.icon,
            color: account.color,
            balance: account.balance,
            subtitle,
            account,
            entries: 0,
          },
        };
      });
  }, [pro, worth, rules, today, t, formatAmount]);

  const personRows = useMemo((): Array<{heading: string; row: DebtsRow}> => {
    // Above zero they owe you: lendings less borrowings (design §2.1 PersonBalance), in exact units.
    const byPerson = new Map<string, {units: number; last: string; entries: number}>();
    for (const debt of allDebts) {
      const found = byPerson.get(debt.debtorId) ?? {units: 0, last: '', entries: 0};
      const units = toMoneyUnits(debt.amount);
      const day = toDayKey(debt.date);
      byPerson.set(debt.debtorId, {
        units: found.units + (isBorrowType(debt.type) ? -units : units),
        last: day > found.last ? day : found.last,
        entries: found.entries + 1,
      });
    }
    return debtors.map(debtor => {
      const id = String(debtor.id);
      const stands = byPerson.get(id) ?? {units: 0, last: '', entries: 0};
      const balance = fromMoneyUnits(stands.units);
      return {
        heading: cleanAccountKind(displayDebtAccountName(debtor.type, t)) || t('debtsTab.noHeading'),
        row: {
          key: `p:${id}`,
          kind: 'person',
          id,
          name: debtor.title,
          icon: debtor.icon || 'user',
          color: debtor.color,
          balance,
          subtitle:
            stands.units === 0 || stands.last === ''
              ? t('debtsTab.nothingBetween')
              : withDirection(balance, t('debtsTab.lastEntry', {date: formatDisplayDate(stands.last, 'dayMonth')}), t),
          entries: stands.entries,
        },
      };
    });
  }, [debtors, allDebts, t]);

  const headings = useMemo((): DebtsHeading[] => {
    const byKey = new Map<string, DebtsHeading>();
    for (const {heading, row} of [...accountRows, ...personRows]) {
      const key = accountKindKey(heading);
      const found = byKey.get(key) ?? {
        key,
        label: heading,
        rows: [],
        above: 0,
        below: 0,
        accountIds: [],
        debtorIds: [],
      };
      const parts = partsOf([toMoneyUnits(row.balance)]);
      found.rows.push(row);
      found.above += parts.above;
      found.below += parts.below;
      (row.kind === 'account' ? found.accountIds : found.debtorIds).push(row.id);
      byKey.set(key, found);
    }
    return [...byKey.values()];
  }, [accountRows, personRows]);

  const above = headings.reduce((sum, heading) => sum + heading.above, 0);
  const below = headings.reduce((sum, heading) => sum + heading.below, 0);

  return {
    pro,
    /** Pro: false until net worth is read, so the header never shows a figure without its accounts. */
    ready: !pro || worth !== null,
    headings,
    /** Units: the above-zero part (owed to you) and the below-zero part (you owe, as it stands, below zero). */
    above,
    below,
    empty: headings.length === 0,
  };
};
