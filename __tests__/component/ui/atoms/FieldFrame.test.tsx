/**
 * FieldFrame (design audit 2026-12, X9; B1 shared spec D): the one input
 * look. A 48 box, radius 12, a 1.5 border that never changes width (no
 * layout shift on focus), coloured error → ink when focused → inputBorder at
 * rest; the label above it in meta, the error below it in the `error` colour
 * and announced politely; dimmed when disabled. The inner input is named by
 * the label and hinted by the error (`fieldA11y`). With `button`, the whole
 * box is one target (DatePicker, PickerField).
 */
import React from 'react';
import {StyleSheet, TextInput} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {FieldFrame, fieldA11y} from '../../../../src/ui/atoms/FieldFrame';
import {renderWithTheme, themeColors} from '../../../harness/render';

const boxStyle = () => StyleSheet.flatten(screen.getByTestId('amount-box').props['style']);

const field = (props: Partial<React.ComponentProps<typeof FieldFrame>> = {}) => (
  <FieldFrame testID="amount" label="Amount" focused={false} {...props}>
    <TextInput {...fieldA11y({label: 'Amount', error: props.error})} />
  </FieldFrame>
);

it('is a 48 box, radius 12, with a 1.5 resting border in inputBorder', async () => {
  const colors = await themeColors();
  await renderWithTheme(field());
  expect(boxStyle()).toMatchObject({
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    gap: 8,
    borderColor: colors.inputBorder,
    backgroundColor: colors.secondaryAccent,
  });
});

it('turns the border to ink when focused, without changing its width', async () => {
  const colors = await themeColors();
  await renderWithTheme(field({focused: true}));
  expect(boxStyle()).toMatchObject({borderWidth: 1.5, borderColor: colors.primaryText});
});

it('shows an error in the error colour, below the box, and announces it', async () => {
  const colors = await themeColors();
  await renderWithTheme(field({focused: true, error: 'More than is left'}));
  // The error wins over focus.
  expect(boxStyle()).toMatchObject({borderWidth: 1.5, borderColor: colors.error});
  const message = screen.getByText('More than is left');
  expect(message.props['accessibilityLiveRegion']).toBe('polite');
  expect(StyleSheet.flatten(message.props['style'])).toMatchObject({color: colors.error});
});

it('names the input by its label and hints it with the error', async () => {
  await renderWithTheme(field({error: 'More than is left'}));
  const input = screen.getByLabelText('Amount');
  expect(input.props['accessibilityHint']).toBe('More than is left');
});

it('has no hint without an error, and shows the label above the box', async () => {
  await renderWithTheme(field());
  expect(screen.getByLabelText('Amount').props['accessibilityHint']).toBeUndefined();
  expect(screen.getByText('Amount')).toBeTruthy();
  expect(screen.getByTestId('amount-box')).not.toContainElement(screen.getByText('Amount'));
});

it('dims when disabled', async () => {
  await renderWithTheme(field({disabled: true}));
  expect(StyleSheet.flatten(screen.getByTestId('amount').props['style'])).toMatchObject({opacity: 0.6});
});

it('draws the leading and trailing slots inside the box', async () => {
  const {Text} = jest.requireActual<typeof import('react-native')>('react-native');
  await renderWithTheme(field({leading: <Text>₹</Text>, trailing: <Text>x</Text>}));
  expect(screen.getByTestId('amount-box')).toContainElement(screen.getByText('₹'));
  expect(screen.getByTestId('amount-box')).toContainElement(screen.getByText('x'));
});

describe('as a button', () => {
  it('is one named target over the whole box, and fires', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <FieldFrame testID="day" focused={false} button={{onPress, accessibilityLabel: 'Date, 4 Dec'}}>
        {null}
      </FieldFrame>,
    );
    const button = screen.getByRole('button', {name: 'Date, 4 Dec'});
    expect(button.props['testID']).toBe('day-box');
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('says it is disabled and does not fire without onPress', async () => {
    await renderWithTheme(
      <FieldFrame focused={false} button={{accessibilityLabel: 'From, Cash'}}>
        {null}
      </FieldFrame>,
    );
    expect(screen.getByRole('button', {name: 'From, Cash'})).toBeDisabled();
  });

  it('can be 56 tall', async () => {
    await renderWithTheme(
      <FieldFrame testID="pick" focused={false} tall button={{onPress: jest.fn(), accessibilityLabel: 'To, Card'}}>
        {null}
      </FieldFrame>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('pick-box').props['style'])).toMatchObject({minHeight: 56});
  });
});
