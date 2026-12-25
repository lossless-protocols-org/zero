import {useCallback, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {useAppDispatch, useAppSelector} from '../../../../store/hooks';
import {selectUserId} from '../../../../store/slices/userIdSlice';
import {fetchDebtors, selectDebtorData} from '../../../../store/slices/debtorDataSlice';
import {fetchAllDebts} from '../../../../store/slices/debtDataSlice';
import {getRules, type RuleData} from '../../../../data/services/recurringService';
import type {AccountBalance} from '../../../../data/services/netWorthService';
import type {WatchedTable} from '../../../../data/services/tableChanges';
import type {RowTag} from '../../../../ui/molecules/AccountListRow';
import {isOverdue, nextMoveInto, ruleLineOf} from '../../../../ui/nextMove';
import {useFreshWhileFocused, useToday} from '../../../../ui/hooks/useFreshWhileFocused';
import {useNetWorth} from '../../../../ui/hooks/useNetWorth';
import {usePersonStandings} from '../../../../ui/hooks/usePersonStandings';
import {useProFeature} from '../../../../ui/hooks/useProFeature';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {headingOf} from '../../../../ui/accountWords';
import {displayAccountName, displayDebtAccountName} from '../../../../i18n/displayNames';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {appendErrorLog} from '../../../../platform/errorLog';
import {accountKindKey, cleanAccountKind, isListed, sideOfType} from '../../../../domain/accounts';
import {fromMoneyUnits, toMoneyUnits} from '../../../../domain/money';
import {partsOf} from '../../../../domain/positions';
import {groupByHeading} from '../../../../domain/headings';
import {useLastChecks, type LastCheck} from '../../../../ui/hooks/useLastChecks';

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
  /** A due date passed with nothing paid: an amber "Needs you" tag, not words in the line (D11). */
  tag?: RowTag;
  /** Whether the row needs which way it is owed when the heading holds both ways (P5-D1). */
  directed: boolean;
  /** Which way, said under the amount, set only under a heading that holds both ways (P5-D1). */
  direction?: string;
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

/**
 * Which way the money is owed, so the direction is not told by colour alone. Only under a heading
 * that holds both ways: otherwise the heading's subtotal already says it ("you owe ₹1,500", P5-D1).
 * A note under the amount, not words leading the line: "You owe · Bill ₹11,718 on 12 Jan" wrapped,
 * and those cards stood taller than the rest (owner walk 2026-12-12).
 */
const directionOf = (balance: number, t: TFunction): string =>
  balance > 0 ? t('debtsTab.noteOwesYou') : t('debtsTab.noteYouOwe');

/**
 * An owed account's line with no bill to tell: nothing owed, or when it was
 * last checked (A7: an opening balance is not a check), '' while that is read.
 */
const quietLineOf = (balance: number, checked: LastCheck, t: TFunction): string => {
  if (balance === 0) {
    return t('debtsTab.nothingOwed');
  }
  if (checked === undefined) {
    return '';
  }
  return checked === null
    ? t('accounts.neverChecked')
    : t('accounts.checkedOn', {date: formatDisplayDate(checked, 'dayMonth')});
};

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
  const standings = usePersonStandings();
  const pro = useProFeature('accounts');
  const {worth} = useNetWorth(pro);
  const owedAccounts = useMemo(
    () =>
      pro && worth ? worth.accounts.filter(account => sideOfType(account.type) === 'owed' && isListed(account)) : [],
    [pro, worth],
  );
  // A7: the day of the last check, as the account's own screen reads it; an opening balance is not one.
  const lastCheckOf = useLastChecks(owedAccounts);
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

  // Moves at midnight and on a return on a new day, and the tab redraws with it (B10, F109b).
  const today = useToday();

  const accountRows = useMemo((): Array<{heading: string; row: DebtsRow}> => {
    return owedAccounts.map(account => {
      const rule = nextMoveInto(rules, account.accountId);
      const directed = account.active && account.balance !== 0;
      // D11: past due, the line says when; "needs you" is the row's amber tag. As on the account's own
      // screen (nextMoveOverdue), a bill past due needs you whatever the card owes today.
      const overdue = account.active && rule !== undefined && isOverdue(rule, today);
      const subtitle = !account.active
        ? t('accounts.closed')
        : rule && (overdue || account.balance !== 0)
          ? ruleLineOf(rule, account.type === 'card', today, t, formatAmount, 'tag')
          : quietLineOf(account.balance, lastCheckOf(account), t);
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
          tag: overdue ? {label: t('debtsTab.needsYouTag'), tone: 'attention'} : undefined,
          directed,
          account,
          entries: 0,
        },
      };
    });
  }, [owedAccounts, rules, today, t, formatAmount, lastCheckOf]);

  const personRows = useMemo((): Array<{heading: string; row: DebtsRow}> => {
    // Above zero they owe you: lendings less borrowings (design §2.1 PersonBalance), in exact units,
    // as they stand today: the same reading as Net worth's Owed (NEW-17).
    return debtors.map(debtor => {
      const id = String(debtor.id);
      const stands = standings.get(id) ?? {units: 0, last: '', entries: 0};
      const balance = fromMoneyUnits(stands.units);
      const settled = stands.units === 0 || stands.last === '';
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
          subtitle: settled
            ? t('debtsTab.nothingBetween')
            : t('debtsTab.lastEntry', {date: formatDisplayDate(stands.last, 'dayMonth')}),
          directed: !settled,
          entries: stands.entries,
        },
      };
    });
  }, [debtors, standings, t]);

  const headings = useMemo(
    (): DebtsHeading[] =>
      // One heading per word whatever its case, the first spelling shown (M4).
      groupByHeading([...accountRows, ...personRows], accountKindKey, ({heading}) => heading).map(group => {
        const rows = group.items.map(({row}) => row);
        const {above, below} = partsOf(rows.map(row => toMoneyUnits(row.balance)));
        const bothWays = above !== 0 && below !== 0;
        return {
          key: group.key,
          label: group.label,
          rows: rows.map(row => (bothWays && row.directed ? {...row, direction: directionOf(row.balance, t)} : row)),
          above,
          below,
          accountIds: rows.filter(row => row.kind === 'account').map(row => row.id),
          debtorIds: rows.filter(row => row.kind === 'person').map(row => row.id),
        };
      }),
    [accountRows, personRows, t],
  );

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
