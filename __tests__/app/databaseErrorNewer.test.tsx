/**
 * Launch item A-10 (3): a database written by a newer app is never reset (the WatermelonDB patch
 * throws instead). The start-up probe meets that error, and the database error screen must show
 * it: the reason, the advice to update and not to uninstall, and the share button.
 */
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import App from '../../App';
import {StorageService} from '../../src/platform/storage';
import {isOnboardedPreference} from '../../src/platform/onboarding';
import {DATA_MIGRATIONS} from '../../src/data/dataMigrations/registry';
import {getErrorLog} from '../../src/platform/errorLog';

// The text the native driver throws (patched DatabaseBridge.cpp and WMDatabaseDriver.java).
const mockNewer = 'Database version 7 is newer than this app supports (6). Update the app to open it.';
const mockSetup: {error: Error | null} = {error: null};

jest.mock('../../src/data/database/database', () => ({
  database: {
    get: jest.fn(() => ({
      query: () => ({
        fetchCount: async () => {
          mockSetup.error = new Error(mockNewer);
          throw mockSetup.error;
        },
        fetch: async () => {
          throw new Error('no database');
        },
      }),
    })),
    write: jest.fn(async () => undefined),
    batch: jest.fn(),
  },
  getDatabaseError: () => mockSetup.error,
}));

it('the database error screen shows the "newer than this app supports" message, the advice and the share button', async () => {
  StorageService.setNumber('data_migration_version', Math.max(...DATA_MIGRATIONS.map(m => m.version)));
  isOnboardedPreference.set(true);

  await render(<App />);
  await screen.findByText('Database failed to load');

  expect(screen.getByText(mockNewer)).toBeTruthy();
  const texts = screen.container.queryAll(node => node.type === 'Text').map(node => node.children.join(''));
  const copy = texts.join(' ');
  expect(copy).toMatch(/update it from the store/i);
  expect(copy).toMatch(/don't uninstall/i);
  expect(copy).not.toMatch(/reinstall/i);
  expect(screen.getByRole('button', {name: 'Share error report'})).toBeTruthy();
  // No screen of the app itself is behind it.
  expect(texts.filter(text => text.length > 0)).toHaveLength(5);
  expect(getErrorLog().filter(entry => entry.message.includes('newer than this app supports'))).toHaveLength(1);
});
