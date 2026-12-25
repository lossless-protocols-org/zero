/**
 * A slow drag must scroll a sheet's list. The sheet's own pan claims a touch after 5 dp, before
 * Android's scroll view does (8 dp), so the two have to be linked as simultaneous. The sheet library
 * links them with `simultaneousHandlers`, which gesture-handler 3's `ScrollView` ignores; its
 * `LegacyScrollView` reads it. Without the patch a drag slower than a flick moved nothing (Moto walk
 * 2026-12-23). Drop the patch only for a library version that links them itself.
 *
 * The same patch keeps the pan's note of "this touch began on a list" in a shared value. As a plain
 * object each worklet had its own copy, the note was lost after onBegin, and pulling a scrolled list
 * back down closed the sheet.
 */
import {readFileSync} from 'fs';
import {join} from 'path';

const modules = join(__dirname, '../../node_modules');
const read = (path: string): string => readFileSync(join(modules, path), 'utf8');

it('the sheet library builds its ScrollView on the gesture-handler one that reads simultaneousHandlers', () => {
  expect(read('react-native-actions-sheet/dist/src/views/create-sheet-scrollable.js')).toContain(
    'simultaneousHandlers={worklet.simultaneousHandlers}',
  );
  expect(read('react-native-actions-sheet/dist/src/views/ScrollView.js')).toContain(
    "import { LegacyScrollView as RNGHScrollView } from 'react-native-gesture-handler';",
  );
});

it('gesture-handler still exports that ScrollView, and its handlers still read the link', () => {
  expect(read('react-native-gesture-handler/src/index.ts')).toContain('LegacyScrollView');
  expect(read('react-native-gesture-handler/src/handlers/gestureHandlerCommon.ts')).toContain("'simultaneousHandlers'");
});

it('the pan keeps what it learned at touch-down where its later worklets can read it', () => {
  const source = read('react-native-actions-sheet/dist/src/index.js');
  expect(source).toContain('var ctxSV = makeMutable({');
  expect(source).not.toMatch(/var ctx = \{/);
});
