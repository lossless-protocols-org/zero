import {Platform, Share} from 'react-native';
import RNFS from 'react-native-fs';
import {generateUniqueKey} from './key';
import {getTimestamp} from '../../../domain/dates';
import {CURRENT_EXPORT_VERSION, type ExportDraft} from './format';
import {entriesToCsv, type CsvView} from './csv';
import {appendErrorLog} from '../../../platform/errorLog';
import {validateExportEnvelope} from './validate';

/**
 * Result of an export attempt.
 * - 'saved'     — the file reached somewhere the user can retrieve it.
 * - 'cancelled' — the user dismissed the iOS share sheet; nothing left the app.
 * - 'failed'    — permission denied or the write threw; an error was surfaced.
 */
export type ExportOutcome = 'saved' | 'cancelled' | 'failed';

/**
 * What the export flows need from the screen. Injected so the flows can be
 * tested without rendering Settings (L2, v2.7.1).
 */
export interface ExportDeps {
  /** Reads the database NOW; null when the read failed (already logged). */
  getAllData: () => Promise<ExportDraft | null>;
  /**
   * `message` replaces the generic failure text when the cause is actionable; shown verbatim.
   * `savedAs` is the file's name when zero chose where it went (Android: Downloads), so the
   * success can say where to find it (BK4); on iOS the share sheet chose, and it is left out.
   */
  handleExportResult: (success: boolean, message?: string, savedAs?: string) => Promise<void>;
  /** Wraps "expenses row 4712 (…), amount: …" in the screen's copy (M2/L7). */
  invalidRowMessage: (detail: string) => string;
  requestStoragePermission: () => Promise<boolean>;
  requestStorageViaDialog: () => Promise<void>;
  shareTitle: string;
  /** Shown when the database holds no user row: there is nothing to back up (M2). */
  noUserMessage: string;
}

/**
 * Shared write path for every export format. Returns whether the bytes
 * reached somewhere the USER can actually get at, which is not the same as
 * "no exception was thrown":
 *
 * - iOS stages the file in TemporaryDirectoryPath and unlinks it once the
 *   share sheet is done (v2.7.1): the sandbox is app-private (Info.plist sets
 *   neither UIFileSharingEnabled nor LSSupportsOpeningDocumentsInPlace), so
 *   the share sheet is the only way the file escapes it, a DISMISSED share
 *   means there is no usable backup however successful the write was, and
 *   files left in Documents would pile up inside iCloud/Finder backups.
 * - Android writes straight to Downloads, permission-gated on API <= 32. A
 *   denied permission used to return silently here — no error, no result —
 *   so the caller could not tell a refusal from a success.
 *
 * `handleDeleteAllData` gates a permanent wipe on this outcome, so it must
 * never report optimistically.
 */
const writeAndShareFile = async (
  deps: ExportDeps,
  fileName: string,
  /** Serialised inside the guarded region: a throw here must also end as a logged 'failed'. */
  serialize: () => string,
): Promise<ExportOutcome> => {
  try {
    if (Platform.OS === 'ios') {
      // NSTemporaryDirectory() ends with a slash; DocumentDirectoryPath did not.
      const path = `${RNFS.TemporaryDirectoryPath.replace(/\/$/, '')}/${fileName}`;
      await RNFS.writeFile(path, serialize(), 'utf8');
      let result: Awaited<ReturnType<typeof Share.share>>;
      try {
        // Resolves from UIActivityViewController's completion handler, i.e.
        // after the chosen target has consumed the file. Known hazard (RN's
        // ActionSheetManager): if the user cancels INSIDE a target such as
        // Mail, some iOS versions may never settle this promise; then the
        // staged file stays until iOS clears tmp. Needs an iOS device check.
        result = await Share.share({
          url: `file://${path}`,
          title: deps.shareTitle,
        });
      } finally {
        // The share target has its own copy by now (or there is none). A
        // failed cleanup is not a failed export, but it goes in Diagnostics.
        await RNFS.unlink(path).catch((error: unknown) => {
          appendErrorLog(
            new Error(
              `export: could not remove staged file ${path}: ${error instanceof Error ? error.message : String(error)}`,
            ),
            false,
          );
        });
      }
      if (result.action === Share.dismissedAction) {
        return 'cancelled';
      }
      await deps.handleExportResult(true);
      return 'saved';
    }

    const storagePermissionGranted = await deps.requestStoragePermission();
    if (!storagePermissionGranted) {
      await deps.requestStorageViaDialog();
      return 'failed';
    }
    const path = `${RNFS.DownloadDirectoryPath}/${fileName}`;
    await RNFS.writeFile(path, serialize(), 'utf8');
    await deps.handleExportResult(true, undefined, fileName);
    return 'saved';
  } catch (error) {
    appendErrorLog(
      new Error(`export of ${fileName} failed: ${error instanceof Error ? error.message : String(error)}`),
      false,
    );
    await deps.handleExportResult(false);
    return 'failed';
  }
};

/** The backup JSON, or why there is none. */
export type BackupJson =
  | {ok: true; json: string}
  | {ok: false; reason: 'readFailed'}
  | {ok: false; reason: 'noUser'}
  | {ok: false; reason: 'invalid'; detail: string | undefined};

/**
 * The backup file's text: the database read NOW, as one envelope, checked
 * against the importer's own validator. The manual export and the automatic
 * backup (3.0, P10) both write exactly this, so there is one backup format.
 *
 * Reads the database rather than a redux snapshot: a budget set in the sheet
 * seconds earlier was missing from the file a snapshot produced (B8).
 */
export const buildBackupJson = async (getAllData: ExportDeps['getAllData']): Promise<BackupJson> => {
  const dataToExport = await getAllData();
  if (!dataToExport) {
    return {ok: false, reason: 'readFailed'};
  }
  if (dataToExport.users.length === 0) {
    // The validator would refuse this file at restore anyway; say why now.
    appendErrorLog(new Error('Export refused: no user row'), false);
    return {ok: false, reason: 'noUser'};
  }
  const envelope = {key: generateUniqueKey(), version: CURRENT_EXPORT_VERSION, data: dataToExport};
  // The file must restore. Raw rows (L4) bypass the model layer's coercions,
  // so a corrupt value would otherwise only be discovered at restore time —
  // when it is the user's only copy.
  const validation = validateExportEnvelope(envelope);
  if (!validation.success) {
    appendErrorLog(new Error(`Export would not restore: ${validation.error ?? 'unknown validation error'}`), false);
    // Rows that an older, laxer import accepted can sit in the database; the
    // user must be told WHICH one, or export and delete-all are both blocked
    // with no way out.
    return {
      ok: false,
      reason: 'invalid',
      detail: describeInvalidRow(dataToExport, validation.issuePath, validation.error),
    };
  }
  // No pretty-printing (L4): indentation was ~45% of the file at 10k rows and
  // the import never needed it. A throw here (out of memory) is a logged failure, never an escape.
  try {
    return {ok: true, json: JSON.stringify(envelope)};
  } catch (error) {
    appendErrorLog(error, false);
    return {ok: false, reason: 'readFailed'};
  }
};

/**
 * The JSON backup. `handleDeleteAllData` awaits this as its backup-before-
 * delete step and will NOT wipe unless it returns 'saved'.
 */
export const exportJson = async (deps: ExportDeps): Promise<ExportOutcome> => {
  const built = await buildBackupJson(deps.getAllData);
  if (!built.ok) {
    await deps.handleExportResult(
      false,
      built.reason === 'noUser'
        ? deps.noUserMessage
        : built.reason === 'invalid' && built.detail
          ? deps.invalidRowMessage(built.detail)
          : undefined,
    );
    return 'failed';
  }
  return writeAndShareFile(deps, `zero_v${CURRENT_EXPORT_VERSION}_${getTimestamp()}.json`, () => built.json);
};

/** "expenses row 4712 (\"Petrol\", 2024-13-45), amount: must not be negative" when the row can be found. */
const describeInvalidRow = (
  data: ExportDraft,
  issuePath: string[] | undefined,
  error: string | undefined,
): string | undefined => {
  if (!error) {
    return undefined;
  }
  const [root, table, index] = issuePath ?? [];
  if (root !== 'data' || !table || index === undefined) {
    return error;
  }
  const rows: unknown = data[table as keyof ExportDraft]; // table comes from the validated schema's own path
  const row: unknown = Array.isArray(rows) ? rows[Number(index)] : undefined;
  if (!row || typeof row !== 'object') {
    return error;
  }
  const label =
    'title' in row && typeof row.title === 'string'
      ? row.title
      : 'description' in row && typeof row.description === 'string'
        ? row.description
        : 'name' in row && typeof row.name === 'string'
          ? row.name
          : undefined;
  const when =
    'date' in row && typeof row.date === 'string'
      ? row.date
      : 'month' in row && typeof row.month === 'string'
        ? row.month
        : undefined;
  const where = [label ? `"${label}"` : undefined, when].filter(Boolean).join(', ');
  return where ? error.replace(/^(\w+ row \d+)/, `$1 (${where})`) : error;
};

/**
 * One-way spreadsheet export; JSON stays the only restore format. A failed
 * read is a failed export — there is no fallback to older data (L2). `view`
 * is what the reader's tier shows (csv.ts); the JSON backup is always whole.
 */
export const exportCsv = async (deps: ExportDeps, view: CsvView): Promise<ExportOutcome> => {
  const data = await deps.getAllData();
  if (!data) {
    await deps.handleExportResult(false);
    return 'failed';
  }
  return writeAndShareFile(deps, `zero_expenses_${getTimestamp()}.csv`, () => entriesToCsv(data, view));
};
