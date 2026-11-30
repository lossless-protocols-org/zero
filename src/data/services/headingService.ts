import {Q} from '@nozbe/watermelondb';
import {database} from '../database/database';
import type {Account} from '../database/models/Account';
import type {Debtor} from '../database/models/Debtor';
import {AccountRuleError} from './accountService';
import {cleanAccountKind, isValidAccountKind} from '../../domain/accounts';

/** The rows under one heading of the owner's (a group, thesis section 4): accounts and people. */
export interface HeadingRows {
  accountIds: readonly string[];
  debtorIds: readonly string[];
}

/**
 * Renames one heading (board a-headings; design R20, §19 G6): every account
 * under it takes the new word as its `kind`, every person under it as their
 * `type`, in one batch, so a reader sees the heading under its old word or
 * its new one, never split. Only those two columns are written (L6), and only
 * where they differ: no balance and no total moves (thesis Result 3). The
 * caller names the rows (a row with no word of its own is listed under a
 * preset that is copy in the user's language, which this layer does not
 * read). Ids that are not the user's are passed over. An empty or over-long
 * word is refused (AccountRuleError kindEmpty, kindTooLong).
 */
export const renameHeading = async (userId: string, rows: HeadingRows, toLabel: string): Promise<void> => {
  const word = cleanAccountKind(toLabel);
  if (word === '') {
    throw new AccountRuleError('kindEmpty');
  }
  if (!isValidAccountKind(word)) {
    throw new AccountRuleError('kindTooLong');
  }
  const accountIds = new Set(rows.accountIds);
  const debtorIds = new Set(rows.debtorIds);
  await database.write(async () => {
    const [accounts, debtors] = await Promise.all([
      database.get<Account>('accounts').query(Q.where('user_id', userId)).fetch(),
      database.get<Debtor>('debtors').query(Q.where('user_id', userId)).fetch(),
    ]);
    const changes = [
      ...accounts
        .filter(account => accountIds.has(account.id) && account.kind !== word)
        .map(account =>
          account.prepareUpdate(changed => {
            changed.kind = word;
          }),
        ),
      ...debtors
        .filter(debtor => debtorIds.has(debtor.id) && debtor.type !== word)
        .map(debtor =>
          debtor.prepareUpdate(changed => {
            changed.type = word;
          }),
        ),
    ];
    if (changes.length > 0) {
      await database.batch(changes);
    }
  });
};
