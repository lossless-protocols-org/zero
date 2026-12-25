import {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {deleteExpenseById} from '../../../data/services/expenseService';
import {deleteIncome} from '../../../data/services/incomeService';
import {deleteTransfer} from '../../../data/services/transferService';
import type {AccountEntry} from '../../../data/services/netWorthService';
import {useDialog} from '../../../ui/context/DialogContext';
import {useUndo} from '../../../ui/context/UndoContext';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useLinkedConfirm} from '../../../ui/hooks/useLinkedConfirm';
import {appendErrorLog} from '../../../platform/errorLog';
import {displayAccountName, displayCategoryName} from '../../../i18n/displayNames';
import {deletedWords, moveTitle} from '../../../ui/undoWords';

/** The entry kinds an account's row deletes by swipe; the others only open where they are edited. */
export const SWIPE_DELETES: ReadonlySet<AccountEntry['kind']> = new Set([
  'expense',
  'income',
  'transferIn',
  'transferOut',
]);

const removerOf = (entry: AccountEntry): (() => Promise<void>) | undefined => {
  switch (entry.kind) {
    case 'expense':
      return () => deleteExpenseById(entry.id);
    case 'income':
      return () => deleteIncome(entry.id);
    case 'transferIn':
    case 'transferOut':
      return () => deleteTransfer(entry.id);
    default:
      return undefined;
  }
};

/** The row's name as the row shows it (owner rulings C11, C12). */
const titleOf = (entry: AccountEntry, t: TFunction): string => {
  if (entry.moveEnds) {
    return moveTitle(
      t,
      entry.note ?? '',
      displayAccountName(entry.moveEnds.from, t),
      displayAccountName(entry.moveEnds.to, t),
    );
  }
  if (entry.kind === 'income' && !entry.label) {
    return entry.category ? displayCategoryName(entry.category.name, t) : t('accounts.incomeLine');
  }
  return entry.label;
};

/**
 * Swipe left on an account's entry row (A1, SD V2 §9.1; owner ruling D-N): a
 * spent, a money in or a move, with no confirm but the app's one undo strip
 * naming the row, as the spending lists do (ui/context/UndoContext). The
 * row is hidden until Undo or the delete is written. A row written with a
 * let-go settlement (D-M) asks first, naming the other row, and is deleted
 * at once. A refund or a row with a person is edited on its own screen and
 * not deleted here.
 */
export const useEntryDelete = () => {
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const {offer} = useUndo();
  const formatAmount = useFormatAmount();
  const confirmLinked = useLinkedConfirm();

  return useCallback(
    async (entry: AccountEntry): Promise<void> => {
      const remove = removerOf(entry);
      if (!remove) {
        return;
      }
      const onFailed = async (error: unknown) => {
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('accounts.deleteFailed')});
      };
      if (entry.kind === 'expense' || entry.kind === 'income') {
        const linked = await confirmLinked({kind: entry.kind, id: entry.id}, 'delete');
        if (linked === 'cancelled') {
          return;
        }
        if (linked === 'confirmed') {
          try {
            await remove();
          } catch (error) {
            await onFailed(error);
          }
          return;
        }
      }
      offer({
        ...deletedWords(t, titleOf(entry, t), formatAmount(Math.abs(entry.amount))),
        hides: entry.id,
        commit: remove,
        onFailed,
      });
    },
    [confirmLinked, offer, showAlert, formatAmount, t],
  );
};
