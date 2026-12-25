/**
 * W7 fault 1 (iOS pass) on the field: "1,234" typed key by key in rupees (two decimals) left
 * "1.234" with Add greyed and no message. The field now says why while the amount is typed,
 * keeps what was typed (never "1.23", a thousand times off), and says nothing for a dinar.
 */
import React, {useState} from 'react';
import {Text} from 'react-native';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {AmountInput} from '../../../../src/ui/atoms/AmountInput';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
const mockCurrency = {symbol: '₹', code: 'INR'};
jest.mock('../../../../src/ui/hooks/useCurrency', () => ({useCurrency: () => mockCurrency}));
jest.mock('../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `${n}`}));
const mockCalculator = {on: false};
jest.mock('../../../../src/ui/hooks/usePreference', () => ({usePreference: () => mockCalculator.on}));

const {setMockTranslations} = jest.requireActual<{setMockTranslations: (e: Record<string, string>) => void}>(
  '../../../harness/mocks/reactI18next',
);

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

const typeKeys = async (keys: readonly string[]) => {
  const reported: string[] = [];
  await renderWithTheme(<Form reported={reported} />);
  await fireEvent(input(), 'focus');
  for (const shown of keys) {
    await fireEvent.changeText(input(), shown);
  }
  return reported;
};

beforeEach(() => {
  mockCalculator.on = false;
  mockCurrency.symbol = '₹';
  mockCurrency.code = 'INR';
  setMockTranslations({'validation.amountDecimals': '{{code}} at most {{count}}'});
});

it('"1,234" keyed in rupees says why Add is greyed and keeps what was typed', async () => {
  // What the field shows before each key: the comma became a point as it was typed.
  const reported = await typeKeys(['1', '1,', '1.2', '1.23', '1.234']);
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
  expect(input().props['value']).toBe('1.234');
  expect(reported.at(-1)).toBe('1.234');
});

it('the message goes once the decimals fit again', async () => {
  await typeKeys(['1', '1,', '1.2', '1.23', '1.234', '1.23']);
  expect(screen.queryByText('validation.amountGroupMark')).toBeNull();
});

it('"1.234" keyed in rupees names the decimals the currency has', async () => {
  const reported = await typeKeys(['1', '1.', '1.2', '1.23', '1.234']);
  expect(screen.getByText('INR at most 2')).toBeTruthy();
  expect(screen.queryByText('validation.amountGroupMark')).toBeNull();
  expect(reported.at(-1)).toBe('1.234');
});

it('"1,234" keyed in dinar is an amount: nothing is said', async () => {
  mockCurrency.symbol = 'KD';
  mockCurrency.code = 'KWD';
  const reported = await typeKeys(['1', '1,', '1.2', '1.23', '1.234']);
  expect(screen.queryByText(/^validation\.amount/)).toBeNull();
  expect(screen.queryByText(/at most/)).toBeNull();
  expect(reported.at(-1)).toBe('1.234');
});

it('with the calculator on, "1,234" keyed in rupees is said and reported unrounded', async () => {
  mockCalculator.on = true;
  const reported = await typeKeys(['1', '1,', '1.2', '1.23', '1.234']);
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
  expect(reported.at(-1)).toBe('1.234');
});

describe('calculator on: a sum with a figure past the currency decimals', () => {
  // "1,234+5" in rupees settled to 6.23 and could be saved (W7 open item a): a figure the
  // currency cannot hold is refused as it is with the calculator off, never rounded into a sum.
  it('is never settled into a rounded amount, and the form gets no amount', async () => {
    mockCalculator.on = true;
    const reported = await typeKeys(['1', '1,', '1.2', '1.23', '1.234', '1.234+', '1.234+5']);
    expect(reported.at(-1)).toBe('');
    await fireEvent(input(), 'blur');
    expect(input().props['value']).not.toBe('6.23');
    expect(reported).not.toContain('6.23');
    expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
  });

  it('a sum whose figures fit still settles, its result rounded to the currency', async () => {
    mockCalculator.on = true;
    const reported = await typeKeys(['1', '10', '100', '100÷', '100÷3']);
    expect(reported.at(-1)).toBe('33.33');
  });
});

describe('a keyed comma is forgotten once the form sets the amount itself (review L3)', () => {
  const Filled = () => {
    const [amount, setAmount] = useState('');
    return (
      <>
        <AmountInput value={amount} onChangeText={setAmount} accessibilityLabel="Amount" />
        <Text onPress={() => setAmount('12.5')}>fill</Text>
      </>
    );
  };

  it('names the decimals, not a thousands separator nobody typed', async () => {
    await renderWithTheme(<Filled />);
    await fireEvent(input(), 'focus');
    await fireEvent.changeText(input(), '1');
    await fireEvent.changeText(input(), '1,');
    await fireEvent.press(screen.getByText('fill'));
    await fireEvent.changeText(input(), '12.55');
    await fireEvent.changeText(input(), '12.555');
    expect(screen.queryByText('validation.amountGroupMark')).toBeNull();
    expect(screen.getByText('INR at most 2')).toBeTruthy();
  });
});

/**
 * E-02 (W8 Android): "1,234" sent as one fast burst of keys became "1.23" with Add enabled. Keys
 * that come faster than the field takes its own text back leave the native text with the ","
 * the field had turned into "."; the last key then looked like two edits at once (a paste), was
 * refused as a thousands separator, and the field quietly kept "1.23", a thousand times off.
 */
it('"1,234" keyed faster than the field redraws is read key by key, never kept as "1.23"', async () => {
  // What the native field holds before each key: the "," stays, as the "." never reached it.
  const reported = await typeKeys(['1', '1,', '1,2', '1,23', '1,234']);
  expect(reported.at(-1)).toBe('1.234');
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
});

/**
 * E-02 (W11 Android, 2 of 5 bursts still "1.23"): two keys can reach the field before it redraws
 * once. The second was judged against the text two keys back, looked like a paste, was refused,
 * and the first key's "1.23" stayed with Add on. Each key is now judged against the native text
 * the key before it left as well.
 */
it('two keys that arrive before one redraw are each read as a key', async () => {
  const reported = await typeKeys(['1', '1,', '1,2']);
  const keyed = (text: string) => (input().props['onChangeText'] as (t: string) => void)(text);
  await act(async () => {
    keyed('1,23');
    keyed('1,234');
  });
  expect(reported.at(-1)).toBe('1.234');
  // The keyed comma stays in the field (E-02, iOS addendum 3): only the form's amount has the point.
  expect(input().props['value']).toBe('1,234');
});

/**
 * Final review M1: "1,234" pasted is a thousands separator however the field got there. In dinar
 * a paste wrongly read as keys saves 1.234 for one thousand two hundred thirty-four, silently.
 */
describe('a pasted "1,234" in dinar is still refused', () => {
  beforeEach(() => {
    mockCurrency.symbol = 'KD';
    mockCurrency.code = 'KWD';
  });

  it('over "1.23" typed with a point', async () => {
    const reported = await typeKeys(['1', '1.', '1.2', '1.23', '1,234']);
    expect(reported.at(-1)).toBe('1.23');
    expect(input().props['value']).toBe('1.23');
  });

  it('after the form set the amount itself', async () => {
    const Filled = () => {
      const [amount, setAmount] = useState('');
      return (
        <>
          <AmountInput value={amount} onChangeText={setAmount} accessibilityLabel="Amount" />
          <Text onPress={() => setAmount('1.23')}>fill</Text>
        </>
      );
    };
    await renderWithTheme(<Filled />);
    await fireEvent(input(), 'focus');
    await fireEvent.changeText(input(), '1');
    await fireEvent.changeText(input(), '1,');
    await fireEvent.changeText(input(), '1,2');
    await fireEvent.press(screen.getByText('fill'));
    // The form set an amount of its own, so the field shows its "1.23" with a point. (A form value
    // equal to what the keys made leaves the keyed "1,23" shown, and a "4" on it is a key: E-02.)
    // A person's paste comes well after the keys were in flight.
    const later = Date.now() + 2000;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    await fireEvent.changeText(input(), '1,234');
    jest.restoreAllMocks();
    expect(input().props['value']).toBe('1.23');
  });
});

/**
 * E-02 wording (W11 iOS, 2 of 5 INR bursts): the native field took the "." the field made of the
 * keyed ",", then two keys arrived before one redraw. The keyed "," was forgotten, so the message
 * named the decimals instead of the thousands separator the user typed.
 */
it('keeps the keyed comma when two keys arrive before one redraw', async () => {
  await typeKeys(['1', '1,', '1.2']);
  const keyed = (text: string) => (input().props['onChangeText'] as (t: string) => void)(text);
  await act(async () => {
    keyed('1.23');
    keyed('1.234');
  });
  expect(input().props['value']).toBe('1.234');
  expect(screen.getByText('validation.amountGroupMark')).toBeTruthy();
});
