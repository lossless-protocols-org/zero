import {useCallback, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {appendErrorLog} from '../../../platform/errorLog';
import {shareReportPdf, type ReportDoc} from '../../../pro/reportPdf';
import {SheetManager} from 'react-native-actions-sheet';
import {useDialog} from '../../../ui/context/DialogContext';
import {entriesListedIn} from '../reportDocs';

/**
 * "Share as PDF" (3.0, plan P12; Pro key `reports`): draws the document the
 * screen built and offers it through the system share sheet. First a small
 * sheet says what the file holds, read from the document itself, and nothing
 * is shared unless the user taps Share (PD2, design audit 2026-12). One at a time;
 * a failure is logged and said, and nothing is left half-made (the native
 * side replaces the last report in the app's cache).
 */
export const useSharePdf = () => {
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const [sharing, setSharing] = useState(false);
  // Read before anything is awaited: two taps in one frame both see the state from before either.
  const busy = useRef(false);

  const share = useCallback(
    async (build: () => ReportDoc, name: string): Promise<void> => {
      if (busy.current) {
        return;
      }
      busy.current = true;
      setSharing(true);
      let failed = false;
      try {
        const doc = build();
        // Busy while the sheet is open, so a second tap opens no second one. `show` settles from
        // the sheet's onClose, which the patched actions-sheet holds on iOS until the native Modal
        // is dismissed, so the system share sheet never opens over it (IOS-6).
        const go = await SheetManager.show('pdf-share-sheet', {
          payload: {count: entriesListedIn(doc, t('reports.pdfEntries'))},
        });
        if (go === true) {
          await shareReportPdf(doc, name);
        }
      } catch (error) {
        appendErrorLog(error, false);
        failed = true;
      } finally {
        // Free before the alert, never after it: an alert that cannot be shown (iOS, over a system
        // sheet still closing) is never dismissed, and it held the button busy until a relaunch (IOS-6).
        busy.current = false;
        setSharing(false);
      }
      if (failed) {
        await showAlert({type: 'error', message: t('reports.pdfFailed')});
      }
    },
    [showAlert, t],
  );

  return {share, sharing};
};
