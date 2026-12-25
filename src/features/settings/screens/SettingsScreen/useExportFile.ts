import {useCallback, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {getAllData} from '../../../../data/services/getService';
import {requestStoragePermission} from '../../../../platform/storagePermission';
import {exportCsv, exportJson, type ExportDeps} from '../../../../data/backup/export/exportFiles';
import type {ExportOutcome} from '../../../../data/backup/export/exportFiles';
import {useProFeature} from '../../../../ui/hooks/useProFeature';

/** The JSON backup and CSV exports, wired to the real data, permission prompt and copy. */
export const useExportFile = (
  handleExportResult: ExportDeps['handleExportResult'],
  requestStorageViaDialog: ExportDeps['requestStorageViaDialog'],
) => {
  const {t} = useTranslation();
  // A CSV holds what this tier shows (owner decision 4): no accounts or hidden income categories without Pro.
  const accounts = useProFeature('accounts');
  const incomeCategories = useProFeature('incomeCategories');
  const deps: ExportDeps = {
    getAllData,
    handleExportResult,
    requestStoragePermission,
    requestStorageViaDialog,
    shareTitle: t('settings.exportShareTitle'),
    noUserMessage: t('settings.exportNoUser'),
    invalidRowMessage: detail => t('settings.exportInvalidRow', {detail}),
    overRestoreLimitMessage: (sizeMb, maxMb) => t('settings.exportOverRestoreLimit', {sizeMb, maxMb}),
  };
  // F29 / I-114 (iOS): a tap above the share sheet closed it and also landed on the row under it.
  // `exporting` is true from the tap until the export settles; the screen takes no taps meanwhile.
  const [exporting, setExporting] = useState(false);
  const holding = useCallback(async (run: () => Promise<ExportOutcome>): Promise<ExportOutcome> => {
    setExporting(true);
    try {
      return await run();
    } finally {
      setExporting(false);
    }
  }, []);
  return {
    exporting,
    exportData: (): Promise<ExportOutcome> => holding(() => exportJson(deps)),
    exportCsvFile: (): Promise<ExportOutcome> => holding(() => exportCsv(deps, {accounts, incomeCategories})),
  };
};
