/**
 * Launch items E-01 and E-02 on the field itself, in a three-decimal currency (Kuwaiti dinar),
 * where a wrong reading is a thousand times off: Arabic-Indic digits are read; a pasted "1,234"
 * is refused in words and the field keeps what it had; a typed 1.234 is an amount.
 */
import React, {useState} from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {AmountInput} from '../../../../src/ui/atoms/AmountInput';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/hooks/useCurrency', () => ({useCurrency: () => ({symbol: 'KD', code: 'KWD'})}));
jest.mock('../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `KD${n}`}));
const mockCalculator = {on: false};
jest.mock('../../../../src/ui/hooks/usePreference', () => ({usePreference: () => mockCalculator.on}));

const input = () => screen.getByLabelText('Amount');

const Form = ({reported, formError}: {reported: string[]; formError?: string}) => {
  const [amount, setAmount] = useState('');
  return (
    <AmountInput
      value={amount}
      onChangeText={text => {
        reported.push(text);
        setAmount(text);
      }}
      accessibilityLabel="Amount"
      error={formError}
    />
  );
};

const open = async (formError?: string) => {
  const reported: string[] = [];
  await renderWithTheme(<Form reported={reported} formError={formError} />);
  await fireEvent(input(), 'focus');
  return reported;
};

beforeEach(() => {
  mockCalculator.on = false;
});

it('reads an amount typed on an Arabic-Indic keypad', async () => {
  const reported = await open();
  for (const [typed, shown] of [
    ['١', '1'],
    ['1٢', '12'],
    ['12٫', '12.'],
    ['12.٥', '12.5'],
  ] as const) {
    await fireEvent.changeText(input(), typed);
    expect(input().props['value']).toBe(shown);
  }
  expect(reported.at(-1)).toBe('12.5');
  expect(screen.queryByText(/^validation\.amount/)).toBeNull();
});

it('reads the Arabic comma as the decimal point, never as nothing (12،5 was 125)', async () => {
  const reported = await open();
  for (const [typed, shown] of [
    ['1', '1'],
    ['12', '12'],
    ['12،', '12.'],
    ['12.5', '12.5'],
  ] as const) {
    await fireEvent.changeText(input(), typed);
    expect(input().props['value']).toBe(shown);
  }
  expect(reported.at(-1)).toBe('12.5');
  expect(screen.queryByText(/^validation\.amount/)).toBeNull();
});

it('reads it too when the next key comes before the field has redrawn', async () => {
  const reported = await open();
  for (const typed of ['1', '12', '12،', '12،5']) {
    await fireEvent.changeText(input(), typed);
  }
  expect(reported.at(-1)).toBe('12.5');
  expect(screen.queryByText(/^validation\.amount/)).toBeNull();
});

it.each(['1,234', '1,234.50', '1.234,50', '١٬٢٣٤', '1،234'])('refuses a pasted %s and says why', async pasted => {
  const reported = await open();
  await fireEvent.changeText(input(), '7');
  await fireEvent.changeText(input(), pasted);
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
  expect(input().props['value']).toBe('7');
  expect(reported.at(-1)).toBe('7');
  expect(reported).not.toContain('1.234');
});

it('the refusal goes with the next amount that is read', async () => {
  await open();
  await fireEvent.changeText(input(), '1,234');
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
  await fireEvent.changeText(input(), '1');
  expect(screen.queryByText('validation.amountGroupMark')).toBeNull();
});

it('a dinar amount typed key by key is kept whole', async () => {
  const reported = await open();
  for (const keystrokes of ['1', '1.', '1.2', '1.23', '1.234']) {
    await fireEvent.changeText(input(), keystrokes);
  }
  expect(reported.at(-1)).toBe('1.234');
  expect(screen.queryByText('validation.amountGroupMark')).toBeNull();
});

it('a character it cannot read is named; what it can read is kept', async () => {
  const reported = await open();
  await fireEvent.changeText(input(), '12');
  await fireEvent.changeText(input(), '12a');
  expect(screen.getByText('validation.amountDigitsOnly')).toBeTruthy();
  expect(reported.at(-1)).toBe('12');
});

it('the refusal is shown in place of the form’s own message, which returns after', async () => {
  await open('form says');
  expect(screen.getByText('form says')).toBeTruthy();
  await fireEvent.changeText(input(), '1,234');
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
  await fireEvent.changeText(input(), '5');
  expect(screen.getByText('form says')).toBeTruthy();
});

it('with the calculator on, a pasted grouped number is refused too and digits are read', async () => {
  mockCalculator.on = true;
  const reported = await open();
  await fireEvent.changeText(input(), '١٢+٣');
  expect(reported.at(-1)).toBe('15');
  await fireEvent.changeText(input(), '1,234+5');
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
  expect(reported.at(-1)).toBe('15');
});
