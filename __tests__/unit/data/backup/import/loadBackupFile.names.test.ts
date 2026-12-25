/**
 * B102, B135 (audit 2026-12-24): what the document picker hands over, and what the reader wants.
 *
 * iOS: the picker gives `url.absoluteString` (@react-native-documents/picker
 * ios/swift/DocumentMetadataBuilder.swift:57), a `file://` URL with every reserved character of the
 * name percent-encoded; react-native-fs wants a plain path (RNFSManager.m readFile:
 * `fileExistsAtPath:`). Node's pathToFileURL encodes a name as NSURL does.
 *
 * Android: the picker gives `uri.toString()` (DocumentMetadataBuilder.kt:48), a `content://` URI
 * whose last segment is the provider's document id, percent-encoded once; react-native-fs parses
 * that very text (RNFSManager.java getFileUri: `Uri.parse(filepath)`) and opens it through the
 * content resolver. A text with no scheme is parsed again as `"file://" + filepath`, where a
 * decoded "#" starts a fragment and a decoded "%" is a bad escape. So on Android every uri, of
 * either scheme, must reach the reader as the picker gave it.
 */
import {pathToFileURL} from 'node:url';
import {Platform} from 'react-native';
import {loadBackupFile, normalizeBackupPath} from '../../../../../src/data/backup/import/loadBackupFile';

/** `android.net.Uri.encode`, as DocumentsContract builds a document uri from its id. */
const androidDocumentUri = (documentId: string): string =>
  `content://com.android.externalstorage.documents/document/${encodeURIComponent(documentId)}`;

const NAMES = ['backup #1.json', 'what? me.json', '100% mine.json', 'a%20b.json', 'ज़ीरो & co.json', "it's (2).json"];

describe('the path read for a picked file', () => {
  it.each(NAMES)('iOS: %s is read by its real name', name => {
    const uri = pathToFileURL(`/private/var/mobile/Containers/Shared/AppGroup/tmp/${name}`).href;
    // The picker's text never holds the bare characters: this is what made decodeURI fall short.
    expect(uri).not.toContain('#');
    expect(normalizeBackupPath(uri)).toBe(`///private/var/mobile/Containers/Shared/AppGroup/tmp/${name}`);
  });

  it('iOS: a file: uri that cannot be decoded has no path', () => {
    expect(normalizeBackupPath('file:///bad%E0%A4%A')).toBe('');
    expect(normalizeBackupPath('file:///half%.json')).toBe('');
  });

  describe('Android', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'android');
    });
    afterEach(() => jest.restoreAllMocks());

    it.each(NAMES)('the content uri of %s reaches the reader untouched', name => {
      const uri = androidDocumentUri(`primary:Download/${name}`);
      expect(normalizeBackupPath(uri)).toBe(uri);
    });

    it.each(NAMES)('so does a file: uri of %s: the reader parses it as a uri', name => {
      const uri = pathToFileURL(`/storage/emulated/0/Download/${name}`).href;
      expect(normalizeBackupPath(uri)).toBe(uri);
    });

    it('a uri is never refused for its escapes: the provider reads them, not zero', () => {
      expect(normalizeBackupPath('content://cloud/doc/bad%E0%A4%A')).toBe('content://cloud/doc/bad%E0%A4%A');
    });
  });
});

describe('a backup saved again by an editor that adds a byte order mark (B135)', () => {
  it('restores: the mark is not part of the JSON', async () => {
    const contents = '\uFEFF{"a":1}';
    const readFile = async (_path: string, encoding: 'utf8' | 'base64'): Promise<string> =>
      encoding === 'utf8' ? contents : Buffer.from(contents, 'utf8').toString('base64');
    await expect(loadBackupFile({uri: 'file:///a.json', name: 'a.json', size: 11}, readFile)).resolves.toEqual({
      ok: true,
      kind: 'json',
      json: {a: 1},
    });
  });
});
