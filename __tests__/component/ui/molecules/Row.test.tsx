/**
 * The one list row (design audit 2026-12, X13, B1 spec §E; P4-C4 subtitles;
 * D-I dashed plan rows). ListRow, AccountListRow, SettingsRow and the
 * spending rows each drew their own row at 48, 55 or 56 dp with three tile
 * rules; Row is the one primitive: 56 (compact 48) minimum, a 36 tile tinted
 * at 0.12 or on `controlFill`, a 13 subtitle on up to two lines (all of it at
 * large text; F27/F110, manual-2026-12),
 * and a default label of title, subtitle, value and amount.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet, Text, type StyleProp, type ViewStyle} from 'react-native';
import {Row} from '../../../../src/ui/molecules/Row';
import {renderWithTheme, themeColors} from '../../../harness/render';
import {hexToRgba} from '../../../../src/ui/colorUtils';
import {PLANNED_HATCH_OPACITY, PLANNED_TINT_OPACITY} from '../../../../src/ui/atoms/Hatch';

/** The hatch is hidden from screen readers (it says nothing); the queries look for it anyway. */
const HIDDEN = {includeHiddenElements: true};

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
beforeEach(() => {
  mockWindow.fontScale = 1;
});

const flat = (style: unknown): ViewStyle => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

// Owner walk 2026-12-12 (home r1): rows were too tall (56, 8 top and bottom, 8 between cards). They are
// 52 with 6 top and bottom, and cards 6 apart: a row with a subtitle is 52, still past the 48 touch minimum.
it('is at least 52 tall with 16 sides, 6 top and bottom and a 12 gap, never a fixed height', async () => {
  await renderWithTheme(<Row title="Rent" testID="row" />);
  const regular = flat(screen.getByTestId('row-body').props['style']);
  expect(regular.minHeight).toBe(52);
  expect(regular.height).toBeUndefined();
  expect(regular.paddingHorizontal).toBe(16);
  expect(regular.paddingVertical).toBe(6);
  expect(regular.gap).toBe(12);
});

it('is at least 48 tall when compact', async () => {
  await renderWithTheme(<Row title="Rent" density="compact" testID="row" />);
  expect(flat(screen.getByTestId('row-body').props['style']).minHeight).toBe(48);
});

it('says title, subtitle, value and amount by default', async () => {
  await renderWithTheme(<Row title="Rent" subtitle="Housing · HDFC" value="1st" amount="₹20,000" />);
  expect(screen.getByLabelText('Rent, Housing · HDFC, 1st, ₹20,000')).toBeTruthy();
});

it('says a given label instead', async () => {
  await renderWithTheme(<Row title="Rent" amount="₹20,000" accessibilityLabel="Rent, twenty thousand" />);
  expect(screen.getByLabelText('Rent, twenty thousand')).toBeTruthy();
});

it('is a button with a chevron when it can be pressed, and answers press and long-press', async () => {
  const onPress = jest.fn();
  const onLongPress = jest.fn();
  await renderWithTheme(<Row title="Rent" onPress={onPress} onLongPress={onLongPress} />);
  const row = screen.getByRole('button', {name: 'Rent'});
  await fireEvent.press(row);
  await fireEvent(row, 'longPress');
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(onLongPress).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('row-chevron', {includeHiddenElements: true})).toBeTruthy();
});

it('is not a button and has no chevron when it cannot be pressed', async () => {
  await renderWithTheme(<Row title="Rent" />);
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByTestId('row-chevron', {includeHiddenElements: true})).toBeNull();
});

it('tints the tile at 0.12 with the thing’s colour', async () => {
  await renderWithTheme(<Row title="Food" dynamicIcon="utensils" tint="#3D9090" />);
  const tinted = flat(screen.getByTestId('row-tile', {includeHiddenElements: true}).props['style']);
  expect(tinted.backgroundColor).toBe(hexToRgba('#3D9090', 0.12));
  expect(tinted.width).toBe(36);
  expect(tinted.borderRadius).toBe(10);
});

it('draws a tile with no colour on controlFill', async () => {
  const colors = await themeColors();
  await renderWithTheme(<Row title="Theme" icon="palette" />);
  expect(flat(screen.getByTestId('row-tile', {includeHiddenElements: true}).props['style']).backgroundColor).toBe(
    colors.controlFill,
  );
});

// F110, F115, F164, F98 (manual-2026-12): one line cut "Checked 30 Nov · no entri…" at the default size.
it('lets a subtitle wrap to a second line at default text size', async () => {
  await renderWithTheme(<Row title="Rent" subtitle="Housing · tomorrow · Harbor savings" />);
  expect(screen.getByText('Housing · tomorrow · Harbor savings').props['numberOfLines']).toBe(2);
});

// F155: a person row lost the account it came from ("You lent ₹500 · from Bank…").
it('lets a title wrap to a second line at default text size', async () => {
  await renderWithTheme(<Row title="You lent ₹500 · from Bank A" />);
  expect(screen.getByText('You lent ₹500 · from Bank A').props['numberOfLines']).toBe(2);
});

// F27: at the largest sizes two lines cut "Spending limit for …", and a value beside the
// title squeezed it to one letter per line ("Fo/ld/er" beside "Change").
it('wraps the subtitle in full and moves the value under the title at the largest text size', async () => {
  mockWindow.fontScale = 3.1;
  await renderWithTheme(<Row title="Folder" subtitle="Spending limit for Dec 2026" value="Change" />);
  expect(screen.getByText('Spending limit for Dec 2026').props['numberOfLines']).toBeUndefined();
  expect(screen.queryByTestId('row-value-end')).toBeNull();
  expect(screen.getByTestId('row-value-under')).toBeTruthy();
  expect(screen.getByText('Change')).toBeTruthy();
});

it('keeps the value at the end at normal text', async () => {
  await renderWithTheme(<Row title="Folder" value="Change" />);
  expect(screen.getByTestId('row-value-end')).toBeTruthy();
});

// F99: "₹50 refunded" was cut beside a 3× title (the amount's 1.6× cap stays: ruling C26).
it('wraps the amount note at large text instead of cutting it', async () => {
  mockWindow.fontScale = 3.1;
  await renderWithTheme(<Row title="Lunch" amount="₹200" amountNote="₹50 refunded" />);
  expect(screen.getByText('₹50 refunded').props['numberOfLines']).toBeUndefined();
});

it('keeps the amount at the end at normal text', async () => {
  await renderWithTheme(<Row title="Rent" amount="₹20,000" />);
  expect(screen.getByTestId('row-amount-end')).toBeTruthy();
});

it('puts the amount under the title at large text', async () => {
  mockWindow.fontScale = 1.5;
  await renderWithTheme(<Row title="Rent" amount="₹20,000" />);
  expect(screen.queryByTestId('row-amount-end')).toBeNull();
  expect(screen.getByTestId('row-amount-under')).toBeTruthy();
  expect(screen.getByText('₹20,000')).toBeTruthy();
});

it('draws a card on the container colour with a 12 radius and a 6 gap below', async () => {
  const colors = await themeColors();
  await renderWithTheme(<Row title="HDFC" container="card" testID="row" />);
  const frame = flat(screen.getByTestId('row').props['style']);
  expect(frame.backgroundColor).toBe(colors.containerColor);
  expect(frame.borderRadius).toBe(12);
  expect(frame.marginBottom).toBe(6);
});

it('shows a title mark, a note under the amount and a trailing control', async () => {
  await renderWithTheme(
    <Row
      title="Netflix"
      titleAccessory={<Text>repeat-mark</Text>}
      amount="₹199"
      amountNote="₹40 back"
      trailing={<Text>control</Text>}
    />,
  );
  expect(screen.getByText('repeat-mark')).toBeTruthy();
  expect(screen.getByText('₹40 back')).toBeTruthy();
  expect(screen.getByText('control')).toBeTruthy();
});

// Owner walk 2026-12-12: every card in a list is one height, 52, at the default size (Home, Money,
// Debts, Coming up): a card's title and its line are one line each, ending in "…", with a tag inline.
// Grouped rows (forms, Settings) keep two lines; from 1.3× every row wraps in full (never cut).
// Replaces "keeps the subtitle to one line when asked": the rule is the card's now, not a prop.
it('keeps a card to one title line and one subtitle line below 1.3×, with the tag inline', async () => {
  await renderWithTheme(
    <Row
      container="card"
      title="A very long name that would wrap"
      subtitle="Checked 1 Nov · none since"
      titleAccessory={<Text>tag</Text>}
      amount="₹4,000"
      amountNote="you owe"
    />,
  );
  expect(screen.getByText('A very long name that would wrap').props['numberOfLines']).toBe(1);
  expect(screen.getByText('Checked 1 Nov · none since').props['numberOfLines']).toBe(1);
  expect(flat(screen.getByTestId('row-body').props['style']).minHeight).toBe(52);
  mockWindow.fontScale = 1.5;
  await renderWithTheme(<Row container="card" title="Fund 2" subtitle="Checked 2 Nov · none since" />);
  expect(screen.getByText('Fund 2').props['numberOfLines']).toBeUndefined();
  expect(screen.getByText('Checked 2 Nov · none since').props['numberOfLines']).toBeUndefined();
});

// Owner walk 2026-12-12 (Coming up r2, device feedback): the hatch takes the row's own colour, the
// same as its icon tile, faint enough that ink and quiet text keep their contrast on any colour.
it('tints a planned row’s hatch with its category colour, and keeps the neutral hatch without one', async () => {
  await renderWithTheme(
    <Row container="card" appearance="planned" dynamicIcon="dumbbell" tint="#D25555" title="Gym" testID="tinted" />,
  );
  await fireEvent(screen.getByTestId('row-hatch', HIDDEN), 'layout', {
    nativeEvent: {layout: {x: 0, y: 0, width: 328, height: 52}},
  });
  expect(flat(screen.getByTestId('hatch-stripes', HIDDEN).props['style']).opacity).toBe(PLANNED_TINT_OPACITY);
  expect(flat(screen.getAllByTestId('hatch-stripe', HIDDEN)[0]!.props['style']).backgroundColor).toBe('#D25555'); // drawn after layout
});

// Owner walk 2026-12-12 (Coming up r2): a planned row, a bill not yet happened, is set apart from real
// entries by the budget meter's hatch on its card, low contrast; shape, height, gap and words unchanged.
describe('a planned row', () => {
  it('draws the shared hatch behind its words in the divider ink, and nothing else changes', async () => {
    const colors = await themeColors();
    await renderWithTheme(
      <>
        <Row
          container="card"
          appearance="planned"
          title="Rent"
          subtitle="Housing · 1 Jan"
          amount="₹18,000"
          testID="planned"
        />
        <Row container="card" title="Lunch" subtitle="Food" amount="₹120" testID="real" />
      </>,
    );
    const hatch = screen.getByTestId('row-hatch', HIDDEN);
    expect(flat(screen.getByTestId('hatch-stripes', HIDDEN).props['style']).opacity).toBe(PLANNED_HATCH_OPACITY);
    await fireEvent(hatch, 'layout', {nativeEvent: {layout: {x: 0, y: 0, width: 328, height: 52}}});
    expect(flat(screen.getAllByTestId('hatch-stripe', HIDDEN)[0]!.props['style']).backgroundColor).toBe(colors.divider); // stripes drawn after layout
    // Behind: the hatch is the card's first child, the row's words come after it.
    const card = screen.getByTestId('planned');
    const [first] = card.children;
    const firstProps: {testID?: string} = typeof first === 'object' ? first.props : {};
    expect(firstProps.testID).toBe('row-hatch');
    // The same card: background, radius, gap, height.
    const [planned, real] = [flat(card.props['style']), flat(screen.getByTestId('real').props['style'])];
    expect(planned).toEqual(real);
    expect(screen.getAllByTestId('row-hatch', HIDDEN)).toHaveLength(1);
    // Nothing new is said: the words already say it is planned.
    expect(screen.getByLabelText('Rent, Housing · 1 Jan, ₹18,000')).toBeTruthy();
  });
});
