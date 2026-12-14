import {useEffect, useState} from 'react';
import {countKeptProDataByKind} from '../../../data/services/proDataService';
import {getAccounts} from '../../../data/services/accountService';
import {getRules} from '../../../data/services/recurringService';
import {sideOfType} from '../../../domain/accounts';
import {appendErrorLog} from '../../../platform/errorLog';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';

/**
 * What stopped or changed for this user when Pro ended (launch item A-06), so the notice
 * names only what applies. These are the figures that differ between the tiers
 * (`__tests__/integration/freeVsProFigures.test.ts`): bills in the budget, cards and loans
 * in Debts; plus the rows Free does not show.
 */
export interface ProEndedFacts {
  /** Recurring entries no longer added (and their reminders, which are off). */
  recurring: number;
  /** An expense rule is still running: with a budget, "left" and "a day" no longer set its bills aside. */
  billsLeftBudget: boolean;
  /** Accounts Free does not show. */
  hiddenAccounts: number;
  /** A card or a loan exists: what is owed on it is out of the Debts totals. */
  owedLeftDebts: boolean;
  /** The user's own income categories exist: money in is shown under one. */
  incomeFolded: boolean;
}

const NOTHING: ProEndedFacts = {
  recurring: 0,
  billsLeftBudget: false,
  hiddenAccounts: 0,
  owedLeftDebts: false,
  incomeFolded: false,
};

/** @internal Read by useProEndedFacts; tests check it alone. */
export const readProEndedFacts = async (userId: string): Promise<ProEndedFacts> => {
  const [kept, accounts, rules] = await Promise.all([countKeptProDataByKind(), getAccounts(userId), getRules(userId)]);
  const countOf = (kind: string): number => kept.find(entry => entry.kind === kind)?.count ?? 0;
  return {
    recurring: countOf('recurring'),
    billsLeftBudget: rules.some(rule => rule.target === 'expense' && rule.status === 'active' && rule.nextRun !== null),
    hiddenAccounts: countOf('accounts'),
    owedLeftDebts: accounts.some(account => sideOfType(account.type) === 'owed'),
    incomeFolded: countOf('incomeCategories') > 0,
  };
};

/**
 * The facts for the "zero Pro has ended" notice, read once when it opens. Until read, and if
 * the read fails (logged), nothing specific is said: the general line still is.
 */
export const useProEndedFacts = (): ProEndedFacts => {
  const userId = useAppSelector(selectUserId);
  const [facts, setFacts] = useState<ProEndedFacts>(NOTHING);
  useEffect(() => {
    if (!userId) {
      return undefined;
    }
    let current = true;
    readProEndedFacts(userId).then(
      read => (current ? setFacts(read) : undefined),
      (error: unknown) => appendErrorLog(error, false),
    );
    return () => {
      current = false;
    };
  }, [userId]);
  return facts;
};
