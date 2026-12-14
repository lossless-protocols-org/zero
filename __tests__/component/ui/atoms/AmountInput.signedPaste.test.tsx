/**
 * Review of Wave 2, findings 1 and 5 (E-02) on the field itself, in a three-decimal currency:
 * a pasted grouped figure with a sign attached is refused in words and the field keeps what it
 * had; it is never typed in as 1.234.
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

const open = async () => {
  const reported: string[] = [];
  await renderWithTheme(<Form reported={reported} />);
  await fireEvent(input(), 'focus');
  return reported;
};

const ATTACHED = ['₹1,234', '$1,234', '€1.234', 'USD1,234', '1,234₹', '(1,234)', '=1,234', '₹12,345'];

describe.each([false, true])('calculator on: %s', calculator => {
  beforeEach(() => {
    mockCalculator.on = calculator;
  });

  it.each(ATTACHED)('refuses a pasted %s and keeps what the field had', async pasted => {
    const reported = await open();
    await fireEvent.changeText(input(), '7');
    await fireEvent.changeText(input(), pasted);
    expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
    expect(input().props['value']).toBe('7');
    expect(reported.at(-1)).toBe('7');
  });
});

it.each(['1,234/-', '+1,234'])('a plain field refuses a pasted %s', async pasted => {
  mockCalculator.on = false;
  const reported = await open();
  await fireEvent.changeText(input(), '7');
  await fireEvent.changeText(input(), pasted);
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
  expect(reported.at(-1)).toBe('7');
});

it('"1,234" pasted over 1234 is refused; the field keeps 1234', async () => {
  mockCalculator.on = false;
  const reported = await open();
  await fireEvent.changeText(input(), '1234');
  await fireEvent.changeText(input(), '1,234');
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
  expect(reported.at(-1)).toBe('1234');
  expect(reported).not.toContain('1.234');
});

describe.each([false, true])('final review, finding 1: calculator on: %s', calculator => {
  beforeEach(() => {
    mockCalculator.on = calculator;
  });

  it.each(['Rs.500', 'INR.250', 'Rs .500'])('refuses a pasted %s in words; it never becomes 0.5', async pasted => {
    const reported = await open();
    await fireEvent.changeText(input(), '7');
    await fireEvent.changeText(input(), pasted);
    expect(screen.getByText('validation.amountMarkInWord')).toBeTruthy();
    expect(input().props['value']).toBe('7');
    expect(reported.at(-1)).toBe('7');
  });
});
