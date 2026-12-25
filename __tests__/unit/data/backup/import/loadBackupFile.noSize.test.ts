/**
 * Launch item A-10 (1): some providers give the picker no size, so the size guard before the read
 * cannot run. A file above the limit must still be refused, as soon as its size is known: after
 * the one read of its bytes, before it is read again as text and parsed.
 */
import {MAX_IMPORT_BYTES, loadBackupFile} from '../../../../../src/data/backup/import/loadBackupFile';

/** A reader over a file of `bytes` bytes of JSON text; it records every read. */
const readerOf = (bytes: number) => {
  const contents = `"${'a'.repeat(bytes - 2)}"`;
  const reads: string[] = [];
  const readFile = async (_path: string, encoding: 'utf8' | 'base64'): Promise<string> => {
    reads.push(encoding);
    return encoding === 'utf8' ? contents : Buffer.from(contents, 'utf8').toString('base64');
  };
  return {reads, readFile};
};

describe('loadBackupFile when the picker gives no size', () => {
  it('refuses a file above 25 MB once its bytes say so: no second read, nothing parsed', async () => {
    const {reads, readFile} = readerOf(MAX_IMPORT_BYTES + 1);
    const parse = jest.spyOn(JSON, 'parse');
    const result = await loadBackupFile({uri: 'content://cloud/doc/1', name: 'big.json', size: null}, readFile);
    const parsed = parse.mock.calls.length;
    parse.mockRestore();
    expect(result).toEqual({ok: false, reason: 'tooLarge', sizeBytes: MAX_IMPORT_BYTES + 1});
    expect(reads).toEqual(['base64']);
    expect(parsed).toBe(0);
  });

  it('reads a file of exactly the limit', async () => {
    const {reads, readFile} = readerOf(MAX_IMPORT_BYTES);
    const result = await loadBackupFile({uri: 'content://cloud/doc/2', name: 'ok.json', size: null}, readFile);
    expect(result.ok).toBe(true);
    expect(reads).toEqual(['base64', 'utf8']);
  });

  it('refuses an encrypted backup above the limit too', async () => {
    const big = Buffer.alloc(MAX_IMPORT_BYTES + 3, 1);
    Buffer.from('ZEROBAK').copy(big);
    const reads: string[] = [];
    const result = await loadBackupFile(
      {uri: 'content://cloud/doc/3', name: 'big.zbak', size: null},
      async (_p, encoding) => {
        reads.push(encoding);
        return big.toString('base64');
      },
    );
    expect(result).toEqual({ok: false, reason: 'tooLarge', sizeBytes: MAX_IMPORT_BYTES + 3});
    expect(reads).toEqual(['base64']);
  });
});
