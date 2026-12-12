import {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {getLinkedEntry, type LinkedEntry} from '../../data/services/settlementPair';
import {appendErrorLog} from '../../platform/errorLog';
import {displayDebtDescription} from '../../i18n/displayNames';
import {useDialog} from '../context/DialogContext';
import {useFormatAmount} from './useFormatAmount';

/** What a linked confirm answered: no pair (ask as usual), or the user's yes or no. */
export type LinkedAnswer = 'unlinked' | 'confirmed' | 'cancelled';

/**
 * NEW-1, owner ruling D-M: a let-go settlement row and the expense or money
 * in written with it move together. Before an edit or delete of either, this
 * asks once, naming the other row ("Settled up" ₹2,000, or the expense
 * "Anindita" ₹2,000). An entry with no pair answers 'unlinked' with nothing
 * shown, so the caller asks its own question (a delete) or just saves (an edit).
 * A failed look-up reads as no pair: the service still moves both rows.
 */
export const useLinkedConfirm = () => {
  const {t} = useTranslation();
  const {showDialog} = useDialog();
  const formatAmount = useFormatAmount();

  return useCallback(
    async (entry: {kind: LinkedEntry['kind']; id: string}, verb: 'edit' | 'delete'): Promise<LinkedAnswer> => {
      let linked: LinkedEntry | null = null;
      try {
        linked = await getLinkedEntry(entry);
      } catch (error) {
        appendErrorLog(error, false);
      }
      if (linked === null) {
        return 'unlinked';
      }
      // A settlement row's stored English description reads in the user's language (M32).
      const title = linked.kind === 'debt' ? displayDebtDescription(linked.title, t) : linked.title;
      const named = {title, amount: formatAmount(linked.amount)};
      const confirmed =
        verb === 'delete'
          ? await showDialog({
              type: 'warning',
              tone: 'danger',
              message: t('debts.linkedDeleteConfirm', named),
              okLabel: t('debts.linkedDeleteOk'),
            })
          : await showDialog({
              type: 'warning',
              message: t('debts.linkedEditConfirm', named),
              okLabel: t('debts.linkedEditOk'),
            });
      return confirmed ? 'confirmed' : 'cancelled';
    },
    [formatAmount, showDialog, t],
  );
};
