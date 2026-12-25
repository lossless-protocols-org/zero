/**
 * S5-001 (25 Dec 2026 run, DATA-130): a data file that is not a database.
 *
 * The real `data/database/database` and the real WatermelonDB SQLite adapter run here, over a
 * native side that fails the way each platform's does for such a file (sqlite error 26, "file is
 * not a database", from the first pragma; native/shared/Database.cpp, JSIHelpers.h runBlock):
 * - iOS: the JSI call that creates the adapter throws, so the adapter's constructor throws.
 * - Android: the same call returns the error, the adapter is built, and its set-up fails.
 */
import React, {type ComponentType} from 'react';
import {render, screen} from '@testing-library/react-native';

/** How the native side answers `nativeWatermelonCreateAdapter` for such a file. */
const installNative = (platform: 'ios' | 'android'): void => {
  const notADatabase = (): Error => new Error('file is not a database');
  Object.assign(globalThis, {
    nativeWatermelonCreateAdapter: (): Error => {
      if (platform === 'ios') {
        throw notADatabase();
      }
      return notADatabase();
    },
  });
};

jest.unmock('../../src/data/database/database');

const showApp = async (): Promise<string[]> => {
  // Required here, once the native side is in place: App builds the database when it is first imported.
  const App = jest.requireActual<{default: ComponentType}>('../../App').default;
  await render(<App />);
  await screen.findByText('Database failed to load');
  return screen.container.queryAll(node => node.type === 'Text').map(node => node.children.join(''));
};

describe('a data file that is not a database (ios)', () => {
  it('shows "Database failed to load" with the error and the share button', async () => {
    installNative('ios');
    const texts = await showApp();
    expect(texts).toContain('file is not a database');
    expect(texts).toContain('Share error report');
  });
});
