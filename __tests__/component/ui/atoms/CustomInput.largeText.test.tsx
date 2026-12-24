/**
 * A field's hint at large text (A-401, R6): a single-line input cannot wrap
 * its placeholder, so at font size 2.0 a long hint was cut ("Savings plan,
 * card bi…" on Move, "Rent, salary, savings…" on the rule form). At large
 * text a field wraps instead and its box grows (FieldFrame's minHeight);
 * return still saves or moves on, never starts a new line, and a pasted line
 * break becomes a space. At normal sizes nothing changes.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {DeviceEventEmitter, Dimensions} from 'react-native';
import {CustomInput} from '../../../../src/ui/atoms/CustomInput';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const HINT = 'Savings plan, card bill, cash from an ATM…';

const textSize = (fontScale: number) =>
  act(() => {
    const pixels = {width: 1080, height: 2400, scale: 2.625, fontScale, densityDpi: 420};
    DeviceEventEmitter.emit('didUpdateDimensions', {windowPhysicalPixels: pixels, screenPhysicalPixels: pixels});
  });

// React Native loads Dimensions lazily, and it subscribes to the native event only then.
beforeAll(() => {
  Dimensions.get('window');
});

afterAll(() => textSize(1));

const field = () => screen.getByLabelText('Note');

const renderField = async (props: Partial<React.ComponentProps<typeof CustomInput>> = {}) => {
  const colors = await themeColors();
  const setInput = jest.fn();
  await renderWithTheme(
    <CustomInput colors={colors} input="" setInput={setInput} label="Note" placeholder={HINT} {...props} />,
  );
  return setInput;
};

it('wraps a long hint at large text instead of cutting it, and return still saves', async () => {
  await textSize(2);
  await renderField();
  expect(field().props['multiline']).toBe(true);
  expect(field().props['placeholder']).toBe(HINT);
  expect(field().props['submitBehavior']).toBe('blurAndSubmit');
});

it('keeps return moving on to the next field when the field wraps', async () => {
  await textSize(2);
  await renderField({returnKeyType: 'next'});
  expect(field().props['submitBehavior']).toBe('submit');
});

it('turns a pasted line break into a space in a field that wraps only for the text size', async () => {
  await textSize(2);
  const setInput = await renderField();
  await fireEvent.changeText(field(), 'Card\nbill');
  expect(setInput).toHaveBeenCalledWith('Card bill');
});

it('stays a single line at normal text size', async () => {
  await textSize(1);
  await renderField();
  expect(field().props['multiline']).toBe(false);
});

it('never wraps a hidden entry', async () => {
  await textSize(2);
  await renderField({secureTextEntry: true});
  expect(field().props['multiline']).toBe(false);
});

it('keeps line breaks in a field the caller made multiline', async () => {
  await textSize(2);
  const setInput = await renderField({multiline: true});
  expect(field().props['submitBehavior']).toBeUndefined();
  await fireEvent.changeText(field(), 'Card\nbill');
  expect(setInput).toHaveBeenCalledWith('Card\nbill');
});

it('keeps what was typed when the text size grows past large while the form is open', async () => {
  await textSize(1);
  const colors = await themeColors();
  await renderWithTheme(
    <CustomInput colors={colors} input="Lent for trip" setInput={jest.fn()} label="Note" placeholder={HINT} />,
  );
  expect(field().props['multiline']).toBe(false);
  await textSize(2);
  expect(field().props['multiline']).toBe(true);
  expect(field().props['value']).toBe('Lent for trip');
});

// S-003 (run 2026-12-25, iPhone): the text size was raised with a form open, and the name field
// came back as a text view with no name and a "return" key. On iOS a field that turns multiline
// after its first draw is swapped for a new native view, and React Native gives that view its
// accessibility label and return key only when those props change, so both were lost. A field
// whose wrapping changes is therefore mounted anew, and gets every prop again.
it('mounts the native field anew when the text size starts or stops wrapping it', async () => {
  await textSize(1);
  const colors = await themeColors();
  const mounted: unknown[] = [];
  const ref = (node: unknown) => {
    if (node !== null) {
      mounted.push(node);
    }
  };
  await renderWithTheme(<CustomInput ref={ref} colors={colors} input="Asha" setInput={jest.fn()} label="Note" />);
  expect(mounted).toHaveLength(1);
  await textSize(2);
  expect(mounted).toHaveLength(2);
  expect(mounted[1]).not.toBe(mounted[0]);
  expect(field().props['multiline']).toBe(true);
  expect(field().props['accessibilityLabel']).toBe('Note');
  expect(field().props['value']).toBe('Asha');
  // A change of size that leaves it wrapping keeps the same field.
  await textSize(2.5);
  expect(mounted).toHaveLength(2);
});
