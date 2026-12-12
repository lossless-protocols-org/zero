import type {TFunction} from 'i18next';
import {accountKindKey, sideOfType, type AccountSide, type AccountType} from '../domain/accounts';
import {headingOf} from './accountWords';

/** One heading of the account picker and the ids listed under it, in order (CU3). */
export interface PickerGroup {
  label: string;
  ids: readonly string[];
}

/**
 * The account picker's groups (CU3): the Money tab's headings first, then the
 * Debts tab's, each in the order its first account comes, as the two tabs
 * list them. Two spellings of one word are one heading (accountKindKey).
 */
export const pickerGroupsOf = (
  rows: ReadonlyArray<{id: string; side: AccountSide; heading: string}>,
): PickerGroup[] => {
  const bySide: Record<AccountSide, Map<string, {label: string; ids: string[]}>> = {held: new Map(), owed: new Map()};
  for (const row of rows) {
    const key = accountKindKey(row.heading);
    const group = bySide[row.side].get(key);
    if (group) {
      group.ids.push(row.id);
    } else {
      bySide[row.side].set(key, {label: row.heading, ids: [row.id]});
    }
  }
  return [...bySide.held.values(), ...bySide.owed.values()];
};

/** Accounts under the headings Money and Debts list them under (headingOf), for the picker's `groups`. */
export const accountPickerGroups = (
  accounts: ReadonlyArray<{id: string; type: AccountType; kind: string}>,
  t: TFunction,
): PickerGroup[] =>
  pickerGroupsOf(
    accounts.map(account => ({id: account.id, side: sideOfType(account.type), heading: headingOf(account, t)})),
  );
