/**
 * AmountInput on FieldFrame (design audit 2026-12, X9, X10, X11):
 * - no "0" placeholder: it read as a value; the symbol is the only hint (X10);
 * - grouped digits while the field is not focused, the raw digits while it is,
 *   and the grouping never reaches the form (a comma is a decimal point to
 *   `normalizeAmountInput`) (X11);
 * - an `error` turns the border and is the input's hint (X9; the refund over-limit);
 * - `allowNegative` keeps one leading minus (X11, for Reconcile in K1), on a keyboard that has one:
 *   iOS numbers-and-punctuation; Android numeric (signed and decimal), not the letter keyboard (K1).
 */
import React from 'react';
import {Platform, StyleSheet} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {AmountInput} from '../../../../src/ui/atoms/AmountInput';
import {renderWithTheme, themeColors} from '../../../harness/render';
import {resetLocalizeMock, setMockCountry} from '../../../harness/mocks/localize';
import {invalidateLocaleCache} from '../../../../src/platform/locale';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/hooks/useCurrency', () => ({useCurrency: () => ({symbol: '₹', code: 'INR'})}));
jest.mock('../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `₹${n}`}));
jest.mock('../../../../src/ui/hooks/usePreference', () => ({usePreference: () => false}));

const input = () => screen.getByLabelText('Amount');

it('has no "0" placeholder', async () => {
  await renderWithTheme(<AmountInput value="" onChangeText={jest.fn()} accessibilityLabel="Amount" />);
  expect(input().props['placeholder']).toBeUndefined();
  expect(input().props['value']).toBe('');
});

it('shows grouped digits when blurred and the raw digits while focused', async () => {
  const onChangeText = jest.fn();
  await renderWithTheme(<AmountInput value="20000" onChangeText={onChangeText} accessibilityLabel="Amount" />);
  expect(input().props['value']).toBe('20,000');
  await fireEvent(input(), 'focus');
  expect(input().props['value']).toBe('20000');
  await fireEvent(input(), 'blur');
  expect(input().props['value']).toBe('20,000');
  // The swap is display only: the form never hears it.
  expect(onChangeText).not.toHaveBeenCalled();
});

it('keeps the typed decimals when grouped', async () => {
  await renderWithTheme(<AmountInput value="20000.50" onChangeText={jest.fn()} accessibilityLabel="Amount" />);
  expect(input().props['value']).toBe('20,000.50');
});

it('shows an unfinished amount as typed', async () => {
  await renderWithTheme(<AmountInput value="12." onChangeText={jest.fn()} accessibilityLabel="Amount" />);
  expect(input().props['value']).toBe('12.');
});

it('reports what is typed, never a grouped string', async () => {
  const onChangeText = jest.fn();
  await renderWithTheme(<AmountInput value="" onChangeText={onChangeText} accessibilityLabel="Amount" />);
  await fireEvent(input(), 'focus');
  await fireEvent.changeText(input(), '20000');
  expect(onChangeText).toHaveBeenLastCalledWith('20000');
});

it('turns the border and hints the input with an error', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <AmountInput
      value="900"
      onChangeText={jest.fn()}
      accessibilityLabel="Amount"
      error="More than is left"
      testID="refund"
    />,
  );
  expect(StyleSheet.flatten(screen.getByTestId('refund-box').props['style'])).toMatchObject({
    borderColor: colors.error,
    borderWidth: 1.5,
  });
  expect(input().props['accessibilityHint']).toBe('More than is left');
  expect(screen.getByText('More than is left').props['accessibilityLiveRegion']).toBe('polite');
});

it('takes a leading minus only with allowNegative', async () => {
  const onChangeText = jest.fn();
  const {rerender} = await renderWithTheme(
    <AmountInput value="" onChangeText={onChangeText} accessibilityLabel="Amount" />,
  );
  await fireEvent.changeText(input(), '-40');
  expect(onChangeText).toHaveBeenLastCalledWith('40');
  await rerender(<AmountInput value="" onChangeText={onChangeText} accessibilityLabel="Amount" allowNegative />);
  await fireEvent.changeText(input(), '-40');
  expect(onChangeText).toHaveBeenLastCalledWith('-40');
});

// F120b (manual-2026-12, I-065): the grouped display wrote an ASCII hyphen ("-1,500"); every other
// figure in zero uses a true minus (U+2212).
it('shows a negative balance with a true minus once grouped', async () => {
  await renderWithTheme(
    <AmountInput value="-20000" onChangeText={jest.fn()} accessibilityLabel="Amount" allowNegative />,
  );
  expect(input().props['value']).toBe('\u221220,000');
});

it('keeps the sign when a keystroke lands on the grouped true-minus display', async () => {
  const onChangeText = jest.fn();
  await renderWithTheme(
    <AmountInput value="-20000" onChangeText={onChangeText} accessibilityLabel="Amount" allowNegative />,
  );
  await fireEvent.changeText(input(), '\u221220,0005');
  expect(onChangeText).toHaveBeenLastCalledWith('-200005');
});

// The focus race (X11 follow-up): a keystroke can land while the field still shows the grouped
// display. A grouping comma must never become a decimal point.
describe('a keystroke on the grouped display', () => {
  it('drops the grouping before the text is read, so "20,000" + 5 is 200005', async () => {
    const onChangeText = jest.fn();
    await renderWithTheme(<AmountInput value="20000" onChangeText={onChangeText} accessibilityLabel="Amount" />);
    expect(input().props['value']).toBe('20,000');
    await fireEvent.changeText(input(), '20,0005');
    expect(onChangeText).toHaveBeenLastCalledWith('200005');
  });

  it('keeps a comma typed while focused as the decimal point', async () => {
    const onChangeText = jest.fn();
    await renderWithTheme(<AmountInput value="12" onChangeText={onChangeText} accessibilityLabel="Amount" />);
    await fireEvent(input(), 'focus');
    await fireEvent.changeText(input(), '12,5');
    expect(onChangeText).toHaveBeenLastCalledWith('12.5');
  });
});

it('selects the whole raw amount on focus when asked, then lets go', async () => {
  const onChangeText = jest.fn();
  await renderWithTheme(
    <AmountInput value="20000" onChangeText={onChangeText} accessibilityLabel="Amount" selectTextOnFocus />,
  );
  await fireEvent(input(), 'focus');
  expect(input().props['value']).toBe('20000');
  expect(input().props['selection']).toEqual({start: 0, end: 5});
  await fireEvent.changeText(input(), '7');
  expect(input().props['selection']).toBeUndefined();
});

it('lets the select-all go when the cursor is moved', async () => {
  await renderWithTheme(
    <AmountInput value="20000" onChangeText={jest.fn()} accessibilityLabel="Amount" selectTextOnFocus />,
  );
  await fireEvent(input(), 'focus');
  await fireEvent(input(), 'selectionChange', {nativeEvent: {selection: {start: 0, end: 5}}});
  expect(input().props['selection']).toEqual({start: 0, end: 5});
  await fireEvent(input(), 'selectionChange', {nativeEvent: {selection: {start: 2, end: 2}}});
  expect(input().props['selection']).toBeUndefined();
});

describe('a field that takes a minus has a keyboard with one', () => {
  afterEach(() => jest.restoreAllMocks());

  it('Android: the signed number keyboard', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithTheme(<AmountInput value="" onChangeText={jest.fn()} accessibilityLabel="Amount" allowNegative />);
    expect(input().props['keyboardType']).toBe('numeric');
  });

  it('iOS: numbers and punctuation', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithTheme(<AmountInput value="" onChangeText={jest.fn()} accessibilityLabel="Amount" allowNegative />);
    expect(input().props['keyboardType']).toBe('numbers-and-punctuation');
  });

  it('a field with no minus keeps the decimal pad on both', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithTheme(<AmountInput value="" onChangeText={jest.fn()} accessibilityLabel="Amount" />);
    expect(input().props['keyboardType']).toBe('decimal-pad');
  });
});

// F96 (I-015): the grouped display is written the way the currency is, like the button and the list
// ("1,25,000" for rupees on an English (US) phone whose Region is India).
describe('grouping follows the currency', () => {
  afterEach(() => {
    resetLocalizeMock();
    invalidateLocaleCache();
  });

  it('groups rupees in lakhs on an India-region phone with an en-US language tag', async () => {
    setMockCountry('IN');
    invalidateLocaleCache();
    const onChangeText = jest.fn();
    await renderWithTheme(<AmountInput value="125000" onChangeText={onChangeText} accessibilityLabel="Amount" />);
    expect(input().props['value']).toBe('1,25,000');
    // A keystroke on that display still drops its grouping first.
    await fireEvent.changeText(input(), '1,25,0005');
    expect(onChangeText).toHaveBeenLastCalledWith('1250005');
  });
});
