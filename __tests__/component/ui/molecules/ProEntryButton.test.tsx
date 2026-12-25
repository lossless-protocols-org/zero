/**
 * The quiet way to zero Pro on every tab (owner 2026-12-25): one icon beside the Settings gear, for
 * someone who is not paying and could. Nobody else sees it, and it only opens the upgrade sheet.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {AppBar} from '../../../../src/ui/molecules/AppBar';
import {ProEntryButton} from '../../../../src/ui/molecules/ProEntryButton';
import type {EntitlementState} from '../../../../src/pro/schema';
import {resetEntitlement, setEntitlement, setLastStoreAnswer} from '../../../harness/mocks/entitlement';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/pro/entitlementStore', () =>
  require('../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
// Jest has no billing module; a store build does.
jest.mock('../../../../src/pro/storeInBuild', () => ({storeInBuild: true}));

beforeEach(() => {
  resetEntitlement();
  jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

const button = () => screen.queryByRole('button', {name: 'pro.title'});

it.each<EntitlementState>(['none', 'expired', 'revoked'])('is there for someone not paying (%s)', async state => {
  setEntitlement({state});
  await renderWithTheme(<ProEntryButton />);
  expect(button()).toBeTruthy();
});

it.each<EntitlementState>(['trial', 'subscribed', 'grace', 'onHold', 'pending'])(
  'is not there while a plan exists or a payment is clearing (%s)',
  async state => {
    setEntitlement({state});
    await renderWithTheme(<ProEntryButton />);
    expect(button()).toBeNull();
  },
);

it('is not there in a build whose store answers that there is none (the GitHub build)', async () => {
  setLastStoreAnswer({kind: 'unknown', reason: 'noStore'});
  await renderWithTheme(<ProEntryButton />);
  expect(button()).toBeNull();
});

it('opens the upgrade sheet and nothing else', async () => {
  await renderWithTheme(<ProEntryButton />);
  await fireEvent.press(screen.getByRole('button', {name: 'pro.title'}));
  expect(SheetManager.show).toHaveBeenCalledTimes(1);
  expect(SheetManager.show).toHaveBeenCalledWith('upgrade-sheet');
});

it('goes away when Pro starts, without a restart', async () => {
  await renderWithTheme(<ProEntryButton />);
  expect(button()).toBeTruthy();
  await React.act(async () => setEntitlement({state: 'subscribed'}));
  expect(button()).toBeNull();
});

it("is in a tab's bar, just before the Settings gear, whatever the tab", async () => {
  setEntitlement({state: 'none'});
  await renderWithTheme(<AppBar variant="tab" title="Debts" />);
  const labels = screen.getAllByRole('button').map(node => node.props['accessibilityLabel']);
  expect(labels).toEqual(['pro.title', 'common.openSettings']);
});

it('a bar that is not a tab has none', async () => {
  setEntitlement({state: 'none'});
  await renderWithTheme(<AppBar variant="pushed" title="Trends" onBack={jest.fn()} />);
  expect(button()).toBeNull();
});
