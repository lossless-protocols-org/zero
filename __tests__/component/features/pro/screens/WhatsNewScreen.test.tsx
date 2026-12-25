/** "What's new in 3.0": what stays free comes first, and there are two ways out. */
import React from 'react';
import {fireEvent, screen, within} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {WhatsNewScreen} from '../../../../../src/features/pro/screens/WhatsNewScreen';
import * as navigationUtils from '../../../../../src/platform/navigationUtils';
import {renderWithTheme} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

beforeEach(() => {
  jest.spyOn(navigationUtils, 'goBack').mockReturnValue(true);
  jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

it('says what stays free before it says what is new', async () => {
  await renderWithTheme(<WhatsNewScreen />);
  expect(screen.getByRole('header', {name: 'pro.whatsNewTitle'})).toBeTruthy();
  const lines = screen
    .getAllByText(/^pro\.whatsNew(Free|Moved|Pro|Where)$/)
    // Cast: these Text nodes render one plain string each.
    .map(node => node.props['children'] as string);
  // E-04: what moved (money in to Home, debts to their own tab) comes above the Pro line.
  expect(lines).toEqual(['pro.whatsNewFree', 'pro.whatsNewMoved', 'pro.whatsNewPro', 'pro.whatsNewWhere']);
});

it('Done goes back and opens nothing', async () => {
  await renderWithTheme(<WhatsNewScreen />);
  await fireEvent.press(screen.getByRole('button', {name: 'pro.whatsNewDone'}));
  expect(navigationUtils.goBack).toHaveBeenCalledTimes(1);
  expect(SheetManager.show).not.toHaveBeenCalled();
});

it('"See zero Pro" goes back and opens the upgrade sheet', async () => {
  await renderWithTheme(<WhatsNewScreen />);
  await fireEvent.press(screen.getByRole('button', {name: 'pro.whatsNewSee'}));
  expect(navigationUtils.goBack).toHaveBeenCalledTimes(1);
  expect(SheetManager.show).toHaveBeenCalledWith('upgrade-sheet');
});

// Owner 2026-12-25: zero Pro is its own block, by the names of what this build has, and no price.
it('names every shipped Pro feature inside the Pro block, each with what it does for a screen reader', async () => {
  await renderWithTheme(<WhatsNewScreen />);
  const pro = within(screen.getByTestId('whats-new-pro'));
  expect(pro.getByText('pro.whatsNewPro')).toBeTruthy();
  for (const feature of ['Accounts', 'Recurring', 'Income', 'Backup', 'MonthStart', 'Trends', 'Reports']) {
    expect(pro.getByText(`pro.feature${feature}`)).toBeTruthy();
    expect(pro.getByLabelText(`pro.feature${feature}. pro.feature${feature}More`)).toBeTruthy();
  }
  expect(screen.queryByText(/price|pricePer/i)).toBeNull();
});

// B121 (audit 2026-12-24): a centred column with no scroll view; at the largest text on a small
// phone its lines were cut or ran under the buttons.
it('its words scroll, centred while they fit, and both buttons stay under them', async () => {
  await renderWithTheme(<WhatsNewScreen />);
  const body = screen.getByTestId('whats-new-body');
  expect(body.type).toBe('RCTScrollView');
  expect(StyleSheet.flatten(body.props['contentContainerStyle'])).toMatchObject({
    flexGrow: 1,
    justifyContent: 'center',
  });
  expect(within(body).getByText('pro.whatsNewWhere')).toBeTruthy();
  expect(within(body).queryByRole('button')).toBeNull();
  expect(screen.getByRole('button', {name: 'pro.whatsNewDone'})).toBeTruthy();
});
