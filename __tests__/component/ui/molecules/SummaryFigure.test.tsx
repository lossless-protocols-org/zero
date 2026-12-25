/**
 * SummaryFigure (design audit 2026-12, D-A; B5 build spec §2; P5-T2, D19,
 * P4-H9, N5, H1/M1): the one figure a screen is about. A 13 label, the 32
 * hero figure on its own line, an optional 13 companion sentence or a split
 * of two parts, and one accessible element whose label joins them.
 */
import React from 'react';
import {StyleSheet, Text} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {SummaryFigure} from '../../../../src/ui/molecules/SummaryFigure';
import {AMOUNT_FONT_CAP} from '../../../../src/ui/atoms/Amount';
import {toneOf} from '../../../../src/ui/accountWords';
import {renderWithTheme, themeColors} from '../../../harness/render';

const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

beforeEach(() => {
  mockWindow.fontScale = 1;
});

const SPLIT = {
  start: {label: 'You owe', amount: '₹500'},
  end: {label: 'Owed to you', amount: '₹200'},
};

const fontSizeOf = (text: string): unknown => StyleSheet.flatten(screen.getByText(text).props['style']).fontSize;

it('is one accessible element whose label joins label, figure, companion and split', async () => {
  await renderWithTheme(
    <SummaryFigure label="Held today, 4 Dec" figure="₹1,200" companion="3 accounts" split={SPLIT} testID="held" />,
  );
  const element = screen.getByLabelText('Held today, 4 Dec, ₹1,200, 3 accounts, You owe, ₹500, Owed to you, ₹200');
  expect(element.props['accessible']).toBe(true);
});

it('takes a spoken label of its own when the caller has a better one', async () => {
  await renderWithTheme(<SummaryFigure label="Spent" figure="₹900" accessibilityLabel="Spent in December, ₹900" />);
  expect(screen.getByLabelText('Spent in December, ₹900')).toBeTruthy();
});

it('draws the label at meta 13 and the figure at hero 32, bold, capped like every amount', async () => {
  await renderWithTheme(<SummaryFigure label="Held today" figure="₹1,200" />);
  expect(fontSizeOf('Held today')).toBe(13);
  const figure = screen.getByText('₹1,200');
  expect(StyleSheet.flatten(figure.props['style'])).toMatchObject({fontSize: 32, fontFamily: 'GoogleSansCode-Bold'});
  expect(figure.props['maxFontSizeMultiplier']).toBe(AMOUNT_FONT_CAP);
  // H1 / P4-H14: the label is not capped; it wraps instead of sharing a row with the figure.
  expect(screen.getByText('Held today').props['maxFontSizeMultiplier']).toBeUndefined();
  expect(screen.getByText('Held today').props['numberOfLines']).toBeUndefined();
});

it('draws the companion as a sentence (PrimaryText at meta), never as a shrink-to-fit Amount', async () => {
  await renderWithTheme(<SummaryFigure label="Spent" figure="₹900" companion="₹30 a day" />);
  const companion = screen.getByText('₹30 a day');
  expect(fontSizeOf('₹30 a day')).toBe(13);
  expect(companion.props['adjustsFontSizeToFit']).toBeUndefined();
  expect(companion.props['numberOfLines']).toBeUndefined();
});

it('keeps zero neutral: the tone toneOf gives a zero figure is the ink', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <>
      <SummaryFigure label="Zero" figure="₹0" figureColor={toneOf(0, colors)} />
      <SummaryFigure label="Below" figure="−₹5" figureColor={toneOf(-5, colors)} />
    </>,
  );
  expect(StyleSheet.flatten(screen.getByText('₹0').props['style']).color).toBe(colors.primaryText);
  expect(StyleSheet.flatten(screen.getByText('−₹5').props['style']).color).toBe(colors.owed);
});

it('lays the split out as one row at normal text sizes', async () => {
  mockWindow.fontScale = 1.2;
  await renderWithTheme(<SummaryFigure label="Owed today" figure="₹300" split={SPLIT} />);
  expect(StyleSheet.flatten(screen.getByTestId('summary-figure-split').props['style'])).toMatchObject({
    flexDirection: 'row',
  });
});

it.each([1.3, 2])('stacks the split at large text (fontScale %p), so neither half is cut (M1)', async fontScale => {
  mockWindow.fontScale = fontScale;
  await renderWithTheme(<SummaryFigure label="Owed today" figure="₹300" split={SPLIT} />);
  expect(StyleSheet.flatten(screen.getByTestId('summary-figure-split').props['style']).flexDirection).not.toBe('row');
});

it('draws a split half in its own colour', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <SummaryFigure label="Owed today" split={{start: SPLIT.start, end: {...SPLIT.end, color: colors.positive}}} />,
  );
  expect(StyleSheet.flatten(screen.getByText('₹200').props['style']).color).toBe(colors.positive);
  expect(screen.queryByText('₹300')).toBeNull(); // no figure: a split alone (Free Debts)
});

it('opens its detail as one button when pressable', async () => {
  const onPress = jest.fn();
  await renderWithTheme(<SummaryFigure label="Net worth today" figure="₹9,000" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', {name: 'Net worth today, ₹9,000'}));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('keeps its children outside the one element, so pills and the meter stay reachable', async () => {
  await renderWithTheme(
    <SummaryFigure label="Spent" figure="₹900">
      <Text accessibilityRole="button">Pill</Text>
    </SummaryFigure>,
  );
  const element = screen.getByLabelText('Spent, ₹900');
  expect(element).not.toContainElement(screen.getByRole('button', {name: 'Pill'}));
});

it('has no card: no background behind it', async () => {
  await renderWithTheme(<SummaryFigure label="Spent" figure="₹900" testID="spent" />);
  const style = StyleSheet.flatten(screen.getByTestId('spent').props['style']);
  expect(style.backgroundColor).toBeUndefined();
  expect(style).toMatchObject({marginTop: 8, marginBottom: 16});
});
