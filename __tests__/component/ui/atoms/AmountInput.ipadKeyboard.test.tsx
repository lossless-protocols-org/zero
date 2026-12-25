/**
 * C-23 (device pass 2026-12-13, iPad simulator, iOS 27.2): on Add spent the
 * amount's decimal pad opened as iPadOS's floating number pad, a popover over
 * Title, Date and Add, and the rest of the screen could not be reached by
 * VoiceOver until it was dismissed. iPadOS 26 and later show the number and
 * decimal pads that way when no keyboard is docked. zero ships for iPad (2.8.0
 * declared device family 1,2), so on iPad the amount takes the docked keyboard
 * on its numbers page (numbers-and-punctuation), as the signed field already
 * does on iOS; the field refuses what is not part of an amount, as there.
 */
import React from 'react';
import {Platform} from 'react-native';
import {screen} from '@testing-library/react-native';
import {AmountInput} from '../../../../src/ui/atoms/AmountInput';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/hooks/useCurrency', () => ({useCurrency: () => mockCurrency}));
jest.mock('../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `${n}`}));
jest.mock('../../../../src/ui/hooks/usePreference', () => ({usePreference: () => false}));

const mockCurrency = {symbol: '₹', code: 'INR'};
const original = Object.getOwnPropertyDescriptor(Platform, 'isPad');
const onPad = (isPad: boolean) => Object.defineProperty(Platform, 'isPad', {get: () => isPad, configurable: true});
afterEach(() => {
  if (original) {
    Object.defineProperty(Platform, 'isPad', original);
  }
  mockCurrency.code = 'INR';
});

const keyboardOf = async (props: {allowNegative?: boolean} = {}) => {
  await renderWithTheme(<AmountInput value="" onChangeText={() => undefined} accessibilityLabel="Amount" {...props} />);
  return screen.getByLabelText('Amount').props['keyboardType'];
};

it('iPad: the amount takes the docked keyboard, not the floating number pad', async () => {
  expect(Platform.OS).toBe('ios');
  onPad(true);
  expect(await keyboardOf()).toBe('numbers-and-punctuation');
});

it('iPad: a currency without decimals too', async () => {
  onPad(true);
  mockCurrency.code = 'JPY';
  expect(await keyboardOf()).toBe('numbers-and-punctuation');
});

it('iPhone keeps the decimal pad, and the signed field its keyboard with a minus', async () => {
  onPad(false);
  expect(await keyboardOf()).toBe('decimal-pad');
  expect(await keyboardOf({allowNegative: true})).toBe('numbers-and-punctuation');
});
