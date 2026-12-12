import {useCallback, useMemo, useRef} from 'react';
import {useTranslation} from 'react-i18next';
import type {RefundListRow} from '../../../domain/types';
import {displayCategoryName} from '../../../i18n/displayNames';
import {appendErrorLog, logRejection} from '../../../platform/errorLog';
import {deleteIncome} from '../../../data/services/incomeService';
import {useDialog} from '../../../ui/context/DialogContext';
import {deletedWords, refundDeletedWords} from '../../../ui/undoWords';
import {useUndo} from '../../../ui/context/UndoContext';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useLinkedConfirm} from '../../../ui/hooks/useLinkedConfirm';
import type {ListRow} from '../listRows';
import {useDeleteExpense} from './useDeleteExpense';

/**
 * A spending list's swipe-delete (R1, R2; owner ruling D-N): no confirm, but
 * the app's one undo strip (ui/context/UndoContext), naming the row ("Deleted
 * 'Zepto' ₹223"), and the row hidden until Undo or the delete is written.
 * Expenses, refunds and (Home, owner ruling B6) money in all delete through
 * here; the refund ids tell the commit which table a row belongs to. An
 * expense's refunds hide with it (A6: groupExpensesByDay, selectMonthTotals).
 *
 * An expense written with a let-go settlement (NEW-1, D-M) deletes its
 * settlement row too, so it is not deferred behind an undo that would not
 * say so: it asks first, naming the other row, and deletes at once.
 */
export const useListDeletion = ({
  targetMonth,
  targetDate,
  refunds,
  rows,
}: {
  targetMonth?: string;
  targetDate?: string;
  refunds: readonly RefundListRow[];
  rows: readonly ListRow[];
}) => {
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  const {offer, hidden} = useUndo();
  const confirmLinked = useLinkedConfirm();
  const refundIds = useMemo(() => new Set(refunds.map(r => r.id)), [refunds]);
  const {commit, onCommitFailed} = useDeleteExpense({targetMonth, targetDate, refundIds});
  const {showAlert} = useDialog();
  // The row is back in the list (the undo host shows it again); record why and say so.
  const onIncomeFailed = useCallback(
    async (error: unknown) => {
      appendErrorLog(error, false);
      await showAlert({type: 'error', message: t('transaction.deleteFailed')});
    },
    [showAlert, t],
  );
  // Read at the tap, so `remove` stays stable for the memoised rows.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const removeAsync = useCallback(
    async (id: string) => {
      const row = rowsRef.current.find(r => String(r.id) === id);
      if (!row) {
        return;
      }
      if (row.kind === 'expense' || row.kind === 'income') {
        const linked = await confirmLinked({kind: row.kind, id}, 'delete');
        if (linked === 'cancelled') {
          return;
        }
        if (linked === 'confirmed') {
          try {
            await (row.kind === 'income' ? deleteIncome(id) : commit(id));
          } catch (error) {
            await (row.kind === 'income' ? onIncomeFailed(error) : onCommitFailed(error));
          }
          return;
        }
      }
      if (row.kind === 'income') {
        // B6: money in deletes from Home as a spent row does; its title is its note, else its category (C11).
        offer({
          ...deletedWords(t, row.title, formatAmount(row.received)),
          hides: id,
          commit: () => deleteIncome(id),
          onFailed: onIncomeFailed,
        });
        return;
      }
      const category = row.category?.name ? displayCategoryName(row.category.name, t) : '';
      // A refund's row carries the signed spend amount (negative); it is named by what came back (C13).
      const amount = formatAmount(Math.abs(row.amount));
      offer({
        ...(row.kind === 'refund'
          ? refundDeletedWords(t, row.title || category, amount)
          : deletedWords(t, row.title || category, amount)),
        hides: id,
        commit: () => commit(id),
        onFailed: onCommitFailed,
      });
    },
    [commit, onCommitFailed, onIncomeFailed, confirmLinked, formatAmount, offer, t],
  );
  const remove = useCallback((id: string) => logRejection(removeAsync(id)), [removeAsync]);

  return {hidden, remove};
};
