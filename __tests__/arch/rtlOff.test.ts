/**
 * E-08 (owner decision 8): right-to-left layout is off for 3.0. zero ships
 * in English only; Android mirrored the layout around English text on a
 * phone set to Arabic, Hebrew, Persian or Urdu (FMT-009), and no screen had
 * been walked mirrored. iOS mirrors only an app localised in such a
 * language, which zero is not. Turning this back on needs the full walk.
 */
import fs from 'node:fs';
import {fromRoot} from '../harness/paths';

it('E-08 the Android manifest turns right-to-left layout off', () => {
  const manifest = fs.readFileSync(fromRoot('android/app/src/main/AndroidManifest.xml'), 'utf8');
  expect(manifest).toContain('android:supportsRtl="false"');
  expect(manifest).not.toContain('android:supportsRtl="true"');
});

it('E-08 the iOS app declares no right-to-left language, so iOS does not mirror it', () => {
  const project = fs.readFileSync(fromRoot('ios/zero.xcodeproj/project.pbxproj'), 'utf8');
  const regions = /knownRegions = \(([^)]*)\)/.exec(project)?.[1] ?? '';
  expect(regions).not.toBe('');
  expect(regions).not.toMatch(/\b(ar|he|fa|ur)\b/);
});
