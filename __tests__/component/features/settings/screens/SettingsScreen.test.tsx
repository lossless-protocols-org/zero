/**
 * Settings, as drawn (canvas a-settings): its sections and rows in order,
 * with a line under a row only where the board has one; the three toggles
 * are switches that say their state.
 *
 * Design audit 2026-12: ST1, the budget row edits the month Home shows and
 * says so when that is not this month; ST2, a row's spoken name carries its
 * value; ST9, "Delete all data" is alone in the last section, in `danger`;
 * D-K, no "Made with passion in India"; P5-ST1, Currency has no line under
 * it; N181, no Language row while one language ships.
 */
import React from 'react';
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {SettingsScreen} from '../../../../../src/features/settings/screens/SettingsScreen';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderInApp, themeColors} from '../../../../harness/render';
import {store} from '../../../../../src/store/store';
import {setMonthSelection} from '../../../../../src/store/slices/monthSelectionSlice';
import {SheetManager} from 'react-native-actions-sheet';
import {formatMonthLabel} from '../../../../../src/platform/dateFormat';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

afterEach(async () => {
  await act(async () => resetEntitlement());
  const now = new Date();
  await act(async () => store.dispatch(setMonthSelection({monthIndex: now.getMonth(), year: now.getFullYear()})));
});

/** Every row's accessible name, top to bottom ("<label>", then its line under it and its value, comma-separated: ST2). */
const rowNames = () =>
  [...screen.getAllByRole('button'), ...screen.getAllByRole('switch')]
    .map(row => String(row.props['accessibilityLabel']))
    .filter(name => name.startsWith('settings.') || name.startsWith('pro.'));

it('lists the rows as drawn, with a line under Budget, Backup and What leaves this device only', async () => {
  await act(async () => setEntitlement({state: 'subscribed', productId: 'zero_pro_yearly'}));
  await renderInApp(<SettingsScreen />);
  await waitFor(() => expect(screen.getByRole('header', {name: 'settings.sectionPro'})).toBeTruthy());
  const names = rowNames();
  expect(names).toEqual(
    expect.arrayContaining([
      'pro.title, pro.statusSubscribedYearly',
      'pro.restore',
      'settings.theme, settings.themeSystem',
      'settings.name',
      'settings.currency',
      'settings.budget, settings.budgetSubtitleMonth',
      'settings.weekStart, Sunday',
      'settings.monthStart, settings.monthStartFirst',
      'settings.exportData',
      'settings.exportCsv',
      'settings.deleteAllData',
      'settings.reportBug',
      'settings.community',
      'settings.rateApp',
      'settings.sourceCode',
      'settings.diagnostics',
      'settings.whatLeavesDevice, settings.whatLeavesDeviceSubtitle',
      'settings.privacyPolicy',
      'settings.termsAndConditions',
      'settings.swipeActions',
      'settings.calculator',
      'settings.widgetAmounts',
    ]),
  );
  expect(names.some(name => name.startsWith('settings.autoBackup, '))).toBe(true);
  // N181: one language ships, so there is nothing to choose.
  expect(names.some(name => name.startsWith('settings.language'))).toBe(false);
  // P5-ST1: no line under Currency.
  expect(names.some(name => name.includes('settings.currencySubtitle'))).toBe(false);
});

it('a toggle row flips its setting and its switch', async () => {
  await renderInApp(<SettingsScreen />);
  const calculator = await screen.findByRole('switch', {name: 'settings.calculator'});
  const before = Boolean(calculator.props['accessibilityState']?.checked);
  await fireEvent.press(calculator);
  await waitFor(() =>
    expect(screen.getByRole('switch', {name: 'settings.calculator'}).props['accessibilityState']).toEqual(
      expect.objectContaining({checked: !before}),
    ),
  );
  expect(
    screen.getAllByTestId(before ? 'toggle-off' : 'toggle-on', {includeHiddenElements: true}).length,
  ).toBeGreaterThan(0);
  await fireEvent.press(screen.getByRole('switch', {name: 'settings.calculator'}));
});

it('ST1: on another month than this one, the budget row says it is the month Home shows', async () => {
  await renderInApp(<SettingsScreen />);
  expect(await screen.findByRole('button', {name: 'settings.budget, settings.budgetSubtitleMonth'})).toBeTruthy();
  const now = new Date();
  await act(async () => store.dispatch(setMonthSelection({monthIndex: now.getMonth(), year: now.getFullYear() - 1})));
  expect(await screen.findByRole('button', {name: 'settings.budget, settings.budgetSubtitleOtherMonth'})).toBeTruthy();
});

it('ST2: a row with a value says the value with its name', async () => {
  await renderInApp(<SettingsScreen />);
  expect(await screen.findByRole('button', {name: 'settings.theme, settings.themeSystem'})).toBeTruthy();
});

it('ST9: Delete all data is the last row, alone in its own section after About, in danger', async () => {
  const colors = await themeColors();
  await renderInApp(<SettingsScreen />);
  // Buttons only, in screen order (the switches are all in Personalization).
  const names = await waitFor(() => {
    const all = screen.getAllByRole('button').map(row => String(row.props['accessibilityLabel']));
    expect(all.length).toBeGreaterThan(10);
    return all;
  });
  expect(names[names.length - 1]).toBe('settings.deleteAllData');
  expect(screen.getByRole('header', {name: 'settings.sectionAbout'})).toBeTruthy();
  expect(screen.getByText('settings.deleteAllData')).toHaveStyle({color: colors.danger});
  // Export and CSV stay in Your data; Delete is no longer beside them.
  expect(names.indexOf('settings.exportCsv')).toBeLessThan(names.indexOf('settings.reportBug'));
  expect(names.indexOf('settings.deleteAllData')).toBeGreaterThan(names.indexOf('settings.termsAndConditions'));
});

it('D-K: no "Made with passion in India" line', async () => {
  await renderInApp(<SettingsScreen />);
  await screen.findByText('settings.footerTagline');
  expect(screen.queryByText('settings.footerMadeWith')).toBeNull();
});

// F159 (manual 2026-12, I-101, B24; ruling B7): with no rule yet there was no way into Coming up (or to
// "Add recurring entry"): Home shows its heading only once a rule exists. Settings has a row, always.
it('with Pro, a Coming up row opens the list of what repeats, rules or none; without Pro there is none', async () => {
  const navigation =
    require('../../../../../src/platform/navigationUtils') as typeof import('../../../../../src/platform/navigationUtils');
  const navigate = jest.spyOn(navigation, 'navigate').mockImplementation(() => undefined);
  try {
    await renderInApp(<SettingsScreen />);
    expect(screen.queryByRole('button', {name: 'recurring.title'})).toBeNull();
    await act(async () => setEntitlement({state: 'subscribed'}));
    await fireEvent.press(await screen.findByRole('button', {name: 'recurring.title'}));
    expect(navigate).toHaveBeenCalledWith('RecurringScreen');
  } finally {
    navigate.mockRestore();
  }
});

// F29 / I-114 (DATA-001, iOS): a tap above the Export share sheet closed the sheet and also opened the
// Automatic backup row under it. While an export is out (its share sheet up) the screen takes no taps;
// once it settles the rows answer again.
it('takes no taps while an export is out, and answers again once it settles', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const exportFiles =
    require('../../../../../src/data/backup/export/exportFiles') as typeof import('../../../../../src/data/backup/export/exportFiles');
  const navigation =
    require('../../../../../src/platform/navigationUtils') as typeof import('../../../../../src/platform/navigationUtils');
  let settle: (outcome: 'saved') => void = () => undefined;
  const pending = new Promise<'saved'>(resolve => {
    settle = resolve;
  });
  jest.spyOn(exportFiles, 'exportJson').mockReturnValue(pending);
  const navigate = jest.spyOn(navigation, 'navigate').mockImplementation(() => undefined);
  try {
    await renderInApp(<SettingsScreen />);
    const autoBackup = await waitFor(() => screen.getByRole('button', {name: /^settings\.autoBackup/}));
    await fireEvent.press(screen.getByRole('button', {name: /^settings\.exportData/}));
    await fireEvent.press(autoBackup);
    expect(navigate).not.toHaveBeenCalledWith('AutoBackupScreen');
    await act(async () => settle('saved'));
    await fireEvent.press(screen.getByRole('button', {name: /^settings\.autoBackup/}));
    expect(navigate).toHaveBeenCalledWith('AutoBackupScreen');
  } finally {
    navigate.mockRestore();
    jest.restoreAllMocks();
  }
});

// REP-004 (R6): the budget sheet opened from Settings said "Every month from Dec 2026" while the same sheet from
// Reports says "December 2026". One sheet names its month one way: in full, as Reports does.
it('opens the budget sheet with the month named in full, as Reports does', async () => {
  const show = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
  await act(async () => store.dispatch(setMonthSelection({monthIndex: 2, year: 2026})));
  await renderInApp(<SettingsScreen />);
  await fireEvent.press(
    await screen.findByRole('button', {name: 'settings.budget, settings.budgetSubtitleOtherMonth'}),
  );
  const call = show.mock.calls.find(([id]) => id === 'budget-sheet');
  // The payload's shape is the budget sheet's; only its month label is read here.
  const payload = call?.[1]?.payload as {monthLabel?: string} | undefined;
  expect(payload?.monthLabel).toBe(formatMonthLabel({start: '2026-03-01', next: '2026-04-01'}));
  expect(payload?.monthLabel).toMatch(/March/);
  show.mockRestore();
});
