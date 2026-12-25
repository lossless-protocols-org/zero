import {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {renameHeading, type HeadingRows} from '../../../data/services/headingService';
import {AccountRuleError} from '../../../data/services/accountService';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';

/** One heading as the sheet lists it: its word and the rows under it (the sheet counts them by kind, D8). */
export interface EditableHeading {
  key: string;
  label: string;
  rows: HeadingRows;
}

/**
 * Opens Edit headings (board a-headings) over the headings Money or Debts shows (M3).
 * A rename writes every row under the heading in one batch (headingService);
 * "New heading" runs `onNew` (the add form, where a new word is typed).
 */
export const useEditHeadings = (onNew: () => void) => {
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const userId = useAppSelector(selectUserId);

  const rename = useCallback(
    async (rows: HeadingRows, label: string): Promise<boolean> => {
      try {
        await renameHeading(userId, rows, label);
        return true;
      } catch (error) {
        if (!(error instanceof AccountRuleError)) {
          appendErrorLog(error, false);
        }
        await showAlert({type: 'error', message: t('debtsTab.renameFailed')});
        return false;
      }
    },
    [userId, showAlert, t],
  );

  return useCallback(
    (headings: readonly EditableHeading[]) => {
      void SheetManager.show('edit-headings-sheet', {payload: {headings, onRename: rename, onNew}});
    },
    [rename, onNew],
  );
};
