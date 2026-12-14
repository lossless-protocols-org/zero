/**
 * E-02, W11 iOS addendum 3: a fast "1,234" in rupees left "134." with Add on. The field turned
 * the keyed "," into "." under the person's fingers; React Native on iOS then puts the caret back
 * counted from the end of the old text, so the next digits landed before the point. While the
 * field has focus it now shows the mark as it was keyed and tells the form the "." amount, so the
 * native text is never replaced by a mark swap and the caret never moves.
 */
import React, {useState} from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {AmountInput} from '../../../../src/ui/atoms/AmountInput';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
const mockCurrency = {symbol: '₹', code: 'INR'};
jest.mock('../../../../src/ui/hooks/useCurrency', () => ({useCurrency: () => mockCurrency}));
jest.mock('../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `${n}`}));
jest.mock('../../../../src/ui/hooks/usePreference', () => ({usePreference: () => false}));

const input = () => screen.getByLabelText('Amount');

let setFromForm: (text: string) => void = () => undefined;
const Form = ({reported, start = ''}: {reported: string[]; start?: string}) => {
  const [amount, setAmount] = useState(start);
  setFromForm = setAmount;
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

const typeKeys = async (keys: readonly string[], start = '') => {
  const reported: string[] = [];
  await renderWithTheme(<Form reported={reported} start={start} />);
  await fireEvent(input(), 'focus');
  for (const text of keys) {
    await fireEvent.changeText(input(), text);
  }
  return reported;
};

beforeEach(() => {
  mockCurrency.symbol = '₹';
  mockCurrency.code = 'INR';
});

it('a keyed "," stays "," in the field while the form gets "."', async () => {
  const reported = await typeKeys(['1', '1,']);
  expect(input().props['value']).toBe('1,');
  expect(reported.at(-1)).toBe('1.');
});

it('keys on the comma the field kept are keys, and a dinar "1,234" is 1.234 with no message', async () => {
  mockCurrency.code = 'KWD';
  const reported = await typeKeys(['1', '1,', '1,2', '1,23', '1,234']);
  expect(input().props['value']).toBe('1,234');
  expect(reported.at(-1)).toBe('1.234');
  expect(screen.queryByText('validation.amountGroupMark')).toBeNull();
  expect(screen.queryByText('validation.amountDigitsOnly')).toBeNull();
});

it('rupees "1,234" keyed on the kept comma still names the thousands separator', async () => {
  await typeKeys(['1', '1,', '1,2', '1,23', '1,234']);
  expect(input().props['value']).toBe('1,234');
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
});

it('a native field that took the "." still types on', async () => {
  const reported = await typeKeys(['1', '1,', '1.2']);
  expect(reported.at(-1)).toBe('1.2');
  expect(screen.queryByText('validation.amountDigitsOnly')).toBeNull();
});

it('a value the form sets is shown as the form set it', async () => {
  await typeKeys(['1', '1,', '1,5']);
  // The form replaces the amount (a template, a reset): its "." is shown, not the old comma.
  await act(async () => setFromForm('2.5'));
  expect(input().props['value']).toBe('2.5');
});

it('a typed point is shown as typed', async () => {
  const reported = await typeKeys(['1', '1.', '1.5']);
  expect(input().props['value']).toBe('1.5');
  expect(reported.at(-1)).toBe('1.5');
});

it('leaving the field shows the amount, not the keyed comma', async () => {
  mockCurrency.code = 'KWD';
  await typeKeys(['1', '1,', '1,5']);
  await fireEvent(input(), 'blur');
  expect(input().props['value']).not.toContain(',5');
  expect(input().props['value']).toMatch(/^1\.5/);
});
