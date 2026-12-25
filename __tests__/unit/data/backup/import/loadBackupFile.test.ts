/**
 * L6 (v2.7.1): the import picker accepted any file type and read it whole
 * into memory before looking at anything (`res.size` was never read). A
 * mis-picked video OOMs Hermes. Files above the limit are refused BEFORE the
 * read; the rest of the pre-validation path (bad uri, bad JSON) lives here
 * too so it can be exercised without the screen.
 */
import {
  MAX_IMPORT_BYTES,
  loadBackupFile,
  normalizeBackupPath,
} from '../../../../../src/data/backup/import/loadBackupFile';
import {clearErrorLog, getErrorLog} from '../../../../../src/platform/errorLog';

const reader = (contents: string, base64 = Buffer.from(contents, 'utf8').toString('base64')) => {
  const calls: string[] = [];
  const readFile = async (path: string, encoding: 'utf8' | 'base64'): Promise<string> => {
    calls.push(encoding === 'utf8' ? path : `${path} as base64`);
    return encoding === 'utf8' ? contents : base64;
  };
  return {calls, readFile};
};

describe('normalizeBackupPath', () => {
  it('strips the file: scheme and percent-decoding, and fails closed on garbage', () => {
    expect(normalizeBackupPath('file:///storage/emulated/0/Download/zero%20v4.json')).toBe(
      '///storage/emulated/0/Download/zero v4.json',
    );
    expect(normalizeBackupPath('content://com.android.providers/document/123')).toBe(
      'content://com.android.providers/document/123',
    );
    expect(normalizeBackupPath(undefined)).toBe('');
    expect(normalizeBackupPath('file:///bad%E0%A4%A')).toBe('');
  });
});

describe('loadBackupFile', () => {
  it('refuses a file above the limit without reading it', async () => {
    const {calls, readFile} = reader('{}');
    const result = await loadBackupFile({uri: 'file:///x.mp4', name: 'x.mp4', size: 100 * 1024 * 1024}, readFile);
    expect(result).toEqual({ok: false, reason: 'tooLarge', sizeBytes: 100 * 1024 * 1024});
    expect(calls).toEqual([]);
  });

  it('the limit is 25 MB inclusive', async () => {
    const {calls, readFile} = reader('{"a":1}');
    await expect(
      loadBackupFile({uri: 'file:///a.json', name: 'a.json', size: MAX_IMPORT_BYTES}, readFile),
    ).resolves.toEqual({ok: true, kind: 'json', json: {a: 1}});
    await expect(
      loadBackupFile({uri: 'file:///a.json', name: 'a.json', size: MAX_IMPORT_BYTES + 1}, readFile),
    ).resolves.toEqual({
      ok: false,
      reason: 'tooLarge',
      sizeBytes: MAX_IMPORT_BYTES + 1,
    });
    // The bytes first (is it encrypted?), then the text: two reads of the one file that fits.
    expect(calls).toHaveLength(2);
    expect(MAX_IMPORT_BYTES).toBe(25 * 1024 * 1024);
  });

  it('reads when the picker does not know the size (null)', async () => {
    const {calls, readFile} = reader('{"a":1}');
    await expect(loadBackupFile({uri: 'file:///a.json', name: 'a.json', size: null}, readFile)).resolves.toEqual({
      ok: true,
      kind: 'json',
      json: {a: 1},
    });
    expect(calls).toEqual(['///a.json as base64', '///a.json']);
  });

  it('reports a bad path and bad JSON as distinct reasons', async () => {
    const {calls, readFile} = reader('not json');
    await expect(loadBackupFile({uri: undefined, name: null, size: 10}, readFile)).resolves.toEqual({
      ok: false,
      reason: 'invalidPath',
    });
    expect(calls).toEqual([]);
    await expect(loadBackupFile({uri: 'file:///a.json', name: 'a.json', size: 10}, readFile)).resolves.toEqual({
      ok: false,
      reason: 'invalidJson',
    });
  });

  it('a file that cannot be read is "unreadable" with the cause, not a failed sync', async () => {
    const readFile = async (): Promise<string> => {
      throw new Error('EACCES');
    };
    const result = await loadBackupFile({uri: 'file:///a.json', name: 'a.json', size: 10}, readFile);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toBe('unreadable');
    expect(!result.ok && result.reason === 'unreadable' && String(result.cause)).toContain('EACCES');
  });

  it('a provider-side error from the picker is unreadable too, without a read', async () => {
    const {calls, readFile} = reader('{}');
    const result = await loadBackupFile(
      {uri: 'file:///a.json', name: 'a.json', size: 10, error: 'Virtual file'},
      readFile,
    );
    expect(!result.ok && result.reason).toBe('unreadable');
    expect(calls).toEqual([]);
  });

  it('an encrypted backup (P10) is recognised by its first bytes, whatever its name, and read again as bytes', async () => {
    // A text read of these bytes throws in react-native-fs (strict UTF-8): they are only ever read as base64.
    const bytes = Buffer.from([0x5a, 0x45, 0x52, 0x4f, 0x42, 0x41, 0x4b, 0x01, 0x01, 0x00, 0xff, 0xfe]).toString(
      'base64',
    );
    const {calls, readFile} = reader('(never read as text)', bytes);
    await expect(
      loadBackupFile({uri: 'file:///zero-backup-2026-11-11.zbak', name: 'renamed.json', size: 10}, readFile),
    ).resolves.toEqual({ok: true, kind: 'encrypted', base64: bytes});
    expect(calls).toEqual(['///zero-backup-2026-11-11.zbak as base64']);
  });

  // F21 (A-107): a photo picked by mistake reads fine as bytes but is not text; it is not a backup,
  // and saying "copy it to Downloads" sent the user moving a file that was already there.
  it('calls a binary file that is not a backup invalid, not unreadable', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe]).toString('base64');
    const readFile = async (_path: string, encoding: 'utf8' | 'base64'): Promise<string> => {
      if (encoding === 'base64') {
        return png;
      }
      // react-native-fs decodes a "utf8" read strictly, and throws on bytes that are not UTF-8.
      throw new Error('Invalid UTF-8');
    };
    await expect(
      loadBackupFile({uri: 'file:///Download/IMG_1.png', name: 'IMG_1.png', size: 10}, readFile),
    ).resolves.toEqual({ok: false, reason: 'invalidJson'});
  });

  // Review fix P4-6: the text read is a second read of the file, so it can fail for a reason that is
  // not "not text" (a cloud copy evicted between the reads, a grant taken back). Still not a backup
  // to restore, but the cause goes to Diagnostics instead of being thrown away.
  it('keeps the cause of a failed text read in the error log', async () => {
    clearErrorLog();
    const readFile = async (_path: string, encoding: 'utf8' | 'base64'): Promise<string> => {
      if (encoding === 'base64') {
        return Buffer.from('{"a":1}', 'utf8').toString('base64');
      }
      throw new Error('the cloud copy was evicted');
    };
    await expect(loadBackupFile({uri: 'file:///zero.json', name: 'zero.json', size: 10}, readFile)).resolves.toEqual({
      ok: false,
      reason: 'invalidJson',
    });
    expect(getErrorLog().map(entry => entry.message)).toEqual([expect.stringContaining('the cloud copy was evicted')]);
  });
});
