/**
 * F88 (A-096, I-107; ruling A8): in a currency without decimals (JPY) the field offers a keypad with
 * no decimal key, and a separator that arrives anyway (a paste, a hardware keyboard) is KEPT: the
 * text on screen is the text the form reads, so 10.5 never becomes 105 (Android) and the field never
 * shows 15 while ¥1 is saved (iOS). The amount rules then say "JPY amounts have no decimal places."
 */
import React, {useState} from 'react';
import {Platform} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {AmountInput} from '../../../../src/ui/atoms/AmountInput';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/hooks/useCurrency', () => ({useCurrency: () => ({symbol: '¥', code: 'JPY'})}));
jest.mock('../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `¥${n}`}));
jest.mock('../../../../src/ui/hooks/usePreference', () => ({usePreference: () => false}));

const input = () => screen.getByLabelText('Amount');

/** A form holding the amount the field reports, as every amount form does. */
const Form = ({reported}: {reported: string[]}) => {
  const [amount, setAmount] = useState('');
  return (
    <AmountInput
      value={amount}
      onChangeText={text => {
        reported.push(text);
        setAmount(text);
      }}
      accessibilityLabel="Amount"
    />
  );
};

afterEach(() => jest.restoreAllMocks());

it.each(['android', 'ios'] as const)('%s: offers the number pad, with no decimal key', async os => {
  jest.replaceProperty(Platform, 'OS', os);
  await renderWithTheme(<AmountInput value="" onChangeText={jest.fn()} accessibilityLabel="Amount" />);
  expect(input().props['keyboardType']).toBe('number-pad');
});

it.each(['android', 'ios'] as const)('%s: shows the same amount it reports when a separator arrives', async os => {
  jest.replaceProperty(Platform, 'OS', os);
  const reported: string[] = [];
  await renderWithTheme(<Form reported={reported} />);
  await fireEvent(input(), 'focus');
  for (const keystrokes of ['1', '10', '10.', '10.5']) {
    await fireEvent.changeText(input(), keystrokes);
    expect(input().props['value']).toBe(keystrokes);
    expect(reported.at(-1)).toBe(keystrokes);
  }
  expect(Number(reported.at(-1))).not.toBe(105);
});

it('keeps a pasted comma amount as a decimal, never as more yen', async () => {
  const reported: string[] = [];
  await renderWithTheme(<Form reported={reported} />);
  await fireEvent(input(), 'focus');
  await fireEvent.changeText(input(), '1,5');
  // Shown as keyed while the field has focus (E-02, iOS addendum 3); the amount is 1.5.
  expect(input().props['value']).toBe('1,5');
  expect(reported.at(-1)).toBe('1.5');
});
