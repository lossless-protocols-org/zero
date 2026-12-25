// FROZEN: the refusal 3.0.0 applies to a backup from a newer app, from src/data/backup/export/format.ts
// as 3.0.0 ships it (base c634b6c, 2026-12-12; CURRENT_EXPORT_VERSION = 6). Never edit.
export const CURRENT_EXPORT_VERSION = 6;
export const isEnvelopeTooNew = (version: number | undefined): boolean =>
  typeof version === 'number' && version > CURRENT_EXPORT_VERSION;
