import type {TFunction} from 'i18next';

/** What the undo strip says for a delete: the strip, its Undo button and what is said aloud (R2, D-N). */
export interface UndoWords {
  message: string;
  undoLabel: string;
  announce: string;
}

/**
 * "Deleted 'Zepto' ₹223": an entry named as its row shows it. A note-less
 * money in is named by its category (owner ruling C11), a move by its note or
 * its two ends (`moveName`, C12); the caller picks the title.
 */
export const deletedWords = (t: TFunction, title: string, amount: string): UndoWords => ({
  message: t('transaction.deleted', {title, amount}),
  undoLabel: t('transaction.undoDeleting', {title, amount}),
  announce: t('transaction.deletedAnnounce', {title, amount}),
});

/** "Deleted ₹50 back on 'Lunch'" (owner ruling C13): a refund is named by what came back and on what. */
export const refundDeletedWords = (t: TFunction, expenseTitle: string, amount: string): UndoWords => ({
  message: t('transaction.refundDeleted', {title: expenseTitle, amount}),
  undoLabel: t('transaction.undoDeletingRefund', {title: expenseTitle, amount}),
  announce: t('transaction.refundDeletedAnnounce', {title: expenseTitle, amount}),
});

/** A move named as its row shows it (C12): its note when it has one, else "Bank A → Cash". */
export const moveTitle = (t: TFunction, note: string, from: string, to: string): string =>
  note || t('transaction.moveName', {from, to});
