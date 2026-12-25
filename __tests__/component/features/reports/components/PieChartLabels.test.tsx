/**
 * The category list under Reports' donut. A row opens its category, and its
 * eye hides it from the chart. Both say what they are to a screen reader
 * (audit 2026-11-08 §9: the row was a touchable with no role, read as
 * fragments), and the eye is a 44 dp target though drawn at 15.
 * Fix run F1: F78 (A-039, I-042: names cut to "Shopp…" / "S." at the largest text).
 */
import React from 'react';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {PieChartLabels} from '../../../../../src/features/reports/components/PieChartLabels';
import {renderWithTheme, themeColors} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `₹${n}`}));

const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
beforeEach(() => {
  mockWindow.fontScale = 1;
});

const slices = [
  {key: 'c1', label: 'Food', value: 300, color: '#111111', categoryId: 'c1', categoryIcon: 'pizza'},
  {key: 'c2', label: 'Fuel', value: 100, color: '#222222', categoryId: 'c2', categoryIcon: 'fuel'},
];

const show = async (extra: Partial<React.ComponentProps<typeof PieChartLabels>> = {}) => {
  const onCategoryPress = jest.fn();
  const onToggleExclude = jest.fn();
  await renderWithTheme(
    <PieChartLabels
      colors={await themeColors()}
      slices={slices}
      onCategoryPress={onCategoryPress}
      onToggleExclude={onToggleExclude}
      {...extra}
    />,
  );
  return {onCategoryPress, onToggleExclude};
};

it('a row is a button that opens its category, biggest first', async () => {
  const {onCategoryPress} = await show();
  const rows = screen.getAllByRole('button').filter(b => b.props['accessibilityHint'] === 'reports.openCategoryHint');
  expect(rows).toHaveLength(2);
  await fireEvent.press(rows[0]!); // two rows found above
  expect(onCategoryPress).toHaveBeenCalledWith('c1');
});

// RP3 (design audit 2026-12): slop never reaches past the row on Android, so the eye owns a 48 box.
it('the eye hides and shows its category, and is a 48 box with no slop', async () => {
  const {onToggleExclude} = await show({excludedKeys: new Set(['c2'])});
  const hide = screen.getByLabelText('reports.hideCategory');
  const show2 = screen.getByLabelText('reports.showCategory');
  await fireEvent.press(hide);
  await fireEvent.press(show2);
  expect(onToggleExclude.mock.calls).toEqual([['c1'], ['c2']]);
  expect(StyleSheet.flatten(hide.props['style'] as StyleProp<ViewStyle>)).toMatchObject({width: 48, height: 48}); // a host style prop
  expect(hide.props['hitSlop']).toBeUndefined();
});

// RP4 (design audit 2026-12): the share in the category's colour on its own tint failed 4.5:1 for all
// 28 colours in both themes. A neutral pill with ink digits; the colour stays on the dot.
it('the share is ink on a neutral pill; the category colour is only on the dot', async () => {
  const colors = await themeColors();
  await show();
  const pct = screen.getByText('75%');
  expect(pct).toHaveStyle({color: colors.primaryText});
  const pill = pct.parent; // the pill View that holds the share's Text
  expect(StyleSheet.flatten(pill?.props['style'] as StyleProp<ViewStyle>)).toMatchObject({
    backgroundColor: colors.secondaryContainerColor,
  });
});

it('without a handler, a row is not a button', async () => {
  await show({onCategoryPress: undefined, onToggleExclude: undefined});
  expect(screen.queryAllByRole('button')).toEqual([]);
  expect(screen.getByText('Food')).toBeOnTheScreen();
});

it('a row says its figures and offers hide as an action: VoiceOver reaches nothing inside it', async () => {
  // Found on the iPhone (2026-11-09): the eye inside the row could not be reached by VoiceOver.
  const {onToggleExclude} = await show();
  const food = screen.getAllByRole('button').find(b => b.props['accessibilityHint'] === 'reports.openCategoryHint');
  expect(food?.props['accessibilityLabel']).toBe('Food, ₹300, 75%');
  expect(food?.props['accessibilityActions']).toEqual([{name: 'toggle', label: 'reports.hideCategory'}]);
  await fireEvent(food!, 'accessibilityAction', {nativeEvent: {actionName: 'toggle'}}); // found above
  expect(onToggleExclude).toHaveBeenCalledWith('c1');
});

it('REP-2: a share under one percent reads "<1%", even when it would round to 1%', async () => {
  // Healthcare at 0.94% on the owner's year (board a-reports: "<1%").
  await show({
    slices: [
      {key: 'c1', label: 'Food', value: 9906, color: '#111111', categoryId: 'c1', categoryIcon: 'pizza'},
      {key: 'c2', label: 'Health', value: 94, color: '#222222', categoryId: 'c2', categoryIcon: 'pill'},
    ],
  });
  const labels = screen
    .getAllByRole('button')
    .filter(b => b.props['accessibilityHint'] === 'reports.openCategoryHint')
    .map(b => b.props['accessibilityLabel'] as string); // the row's label is a string (see above)
  expect(labels[1]).toMatch(/^Health, ₹94, reports\.underOnePercent/);
  expect(labels[0]).toBe('Food, ₹9906, 99%');
});

it('wraps category names at the largest text size instead of cutting them, on a line of their own', async () => {
  mockWindow.fontScale = 2;
  await show({slices: [{...slices[0]!, label: 'Transportation'}]}); // the fixture's first slice exists
  const name = screen.getByText('Transportation');
  expect(name.props['numberOfLines']).toBeUndefined();
  // The figures sit on the next line, so the name has the row's whole width.
  let line = name.parent;
  while (line && line.type !== 'View') {
    line = line.parent;
  }
  expect(line).not.toContainElement(screen.getByText('₹300'));
  expect(screen.getByLabelText('reports.hideCategory')).toBeTruthy();
});

// Owner walk 2026-12-12 (Reports ask 2): the cards were 70 tall, 10 above and below the eye's 48 box.
// Now the eye's box is the card's height (52, Row's regular measure); a budget line and the stacked
// large-text layout keep room of their own, so nothing touches the edge.
const cardStyle = (key: string): ViewStyle =>
  StyleSheet.flatten(screen.getByTestId(`category-card-${key}`).props['style'] as StyleProp<ViewStyle>) ?? {}; // a host style prop

it('a category card is as tall as its 48 eye box needs, no taller', async () => {
  await show();
  const card = cardStyle('c1');
  expect(card.minHeight).toBe(52);
  expect(card.paddingTop ?? card.paddingVertical ?? 0).toBe(0);
  expect(card.paddingBottom ?? card.paddingVertical ?? 0).toBe(0);
  expect(card.marginBottom).toBe(6); // Row's card gap (Home round 1)
});

it('a card without an eye still keeps a 48 target', async () => {
  await show({onToggleExclude: undefined});
  expect(Number(cardStyle('c1').minHeight)).toBeGreaterThanOrEqual(48);
});

it('a card with a category budget keeps room under its budget line', async () => {
  await show({categoryBudgets: {c1: {amount: 500}}});
  expect(cardStyle('c1').paddingBottom).toBe(8);
  expect(cardStyle('c2').paddingBottom ?? 0).toBe(0);
});

it('from 1.3x the stacked card keeps room above the name and under the figures', async () => {
  mockWindow.fontScale = 1.3;
  await show();
  expect(cardStyle('c1')).toMatchObject({paddingTop: 8, paddingBottom: 8});
});
