/**
 * Add Category (board a-cat-add): the icon and colour rows always show an
 * icon and a swatch, so their action reads "Change" before anything is
 * picked (CAT-3), never "Choose".
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import {CategoryEntry} from '../../../../../src/features/categories/components/CategoryEntry';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

it('CAT-3 a new category’s icon and colour rows say "Change"', async () => {
  await renderInApp(<CategoryEntry kind="expense" />);
  expect(screen.getAllByText('common.change')).toHaveLength(2);
  expect(screen.queryByText('common.choose')).toBeNull();
});

/** C5 (design audit 2026-12): the income form said "e.g. Stationery"; each kind gets its own example. */
it.each([
  ['expense', 'category.namePlaceholder'],
  ['income', 'category.incomeNamePlaceholder'],
] as const)('C5 a new %s category’s name field suggests a name of its kind', async (kind, placeholder) => {
  await renderInApp(<CategoryEntry kind={kind} />);
  expect(screen.getByPlaceholderText(placeholder)).toBeTruthy();
});

/** C19 (manual-2026-12 F68): picked default chips are added on their own; a cleared name beside them is no error. */
it('shows no name error while default chips are picked and the name is blank', async () => {
  await renderInApp(<CategoryEntry kind="expense" />);
  const name = screen.getByLabelText('category.nameLabel');
  await fireEvent.changeText(name, 'x');
  await fireEvent.changeText(name, '');
  expect(screen.getByText(/Enter a category name/)).toBeTruthy();
  const chip = screen.getAllByRole('button').find(button => button.props['accessibilityState']?.selected === false);
  expect(chip).toBeDefined();
  // Safe: asserted defined on the line above.
  await fireEvent.press(chip!);
  expect(screen.queryByText(/Enter a category name/)).toBeNull();
  expect(screen.queryByText(/can only contain/)).toBeNull();
  expect(screen.getByRole('button', {name: 'common.add'}).props['accessibilityState']).toMatchObject({disabled: false});
});

// F77 (manual-2026-12, A-035): uiautomator measured the default chips at 44 dp (36 drawn, 8 below);
// a slop is not measured. Each chip's own box is 48 tall now, the 36 chip drawn inside it.
it('gives every default chip a box at least 48 tall, with no slop', async () => {
  await renderInApp(<CategoryEntry kind="expense" />);
  const chips = screen
    .getAllByRole('button')
    .filter(button => button.props['accessibilityState']?.selected !== undefined);
  expect(chips.length).toBeGreaterThan(0);
  for (const chip of chips) {
    expect(StyleSheet.flatten(chip.props['style'])?.minHeight).toBeGreaterThanOrEqual(48);
    expect(chip.props['hitSlop']).toBeUndefined();
  }
});

// F78 (R6, iOS AX5): the chips kept a fixed 36 and one line, so 'Insurance' read 'Insura', cut top and bottom.
it('lets every default chip grow with the text: no fixed height, its name never cut to one line', async () => {
  await renderInApp(<CategoryEntry kind="expense" />);
  const chips = screen
    .getAllByRole('button')
    .filter(button => button.props['accessibilityState']?.selected !== undefined);
  expect(chips.length).toBeGreaterThan(0);
  for (const chip of chips) {
    const drawn = chip.children[0];
    expect(drawn).toBeDefined();
    if (drawn === undefined || typeof drawn === 'string') continue; // narrowed; the expects above and below fail first
    expect(StyleSheet.flatten(drawn.props['style'])?.height).toBeUndefined();
    const name = screen.getByText(String(chip.props['accessibilityLabel']));
    expect(name.props['numberOfLines']).toBeUndefined();
  }
});

/** B186 (CATA-104): with a chip chosen, a typed name that cannot be saved switches Add off and says why. */
it('B186 keeps Add off while a chip is chosen and the typed name is invalid', async () => {
  await renderInApp(<CategoryEntry kind="expense" />);
  const chip = screen.getAllByRole('button').find(button => button.props['accessibilityState']?.selected === false);
  expect(chip).toBeDefined();
  // Safe: asserted defined on the line above.
  await fireEvent.press(chip!);
  const add = () => screen.getByRole('button', {name: 'common.add'}).props['accessibilityState'];
  expect(add()).toMatchObject({disabled: false});
  await fireEvent.changeText(screen.getByLabelText('category.nameLabel'), '!!!');
  expect(add()).toMatchObject({disabled: true});
  expect(screen.getByText(/can only contain/)).toBeTruthy();
});
