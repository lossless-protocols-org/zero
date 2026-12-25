/**
 * X7 / X1 (design audit 2026-12): PrimaryButton gains a `danger` variant for
 * verbs that remove data — fill `danger`, label `onDanger`. X2: a disabled
 * filled button (primary or danger) draws `disabledFill` with an `onDisabled`
 * label, no longer a grey only 2.16:1 from the live ink. `secondary` sits on
 * `controlFill` (X5). `dangerText` is the quiet removal verb on a form (X7).
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {PrimaryButton} from '../../../../src/ui/atoms/PrimaryButton';
import {renderWithTheme, themeColors} from '../../../harness/render';
import type {ThemeColors} from '../../../../src/ui/context/ThemeContext';

let colors: ThemeColors;
beforeAll(async () => {
  colors = await themeColors();
});

const fillOf = (label: string): unknown => {
  const button = screen.getByRole('button', {name: label});
  // The fill is drawn by the button's one inner View.
  const inner = button.children[0];
  return typeof inner === 'string' || inner === undefined
    ? undefined
    : StyleSheet.flatten(inner.props['style']).backgroundColor;
};

it('a danger button fills with `danger` and labels in `onDanger`', async () => {
  await renderWithTheme(
    <PrimaryButton colors={colors} buttonTitle="Delete everything" variant="danger" onPress={jest.fn()} />,
  );
  expect(fillOf('Delete everything')).toBe(colors.danger);
  expect(screen.getByText('Delete everything')).toHaveStyle({color: colors.onDanger});
});

it('a disabled danger button draws the disabled fill and says it is disabled', async () => {
  await renderWithTheme(
    <PrimaryButton colors={colors} buttonTitle="Delete" variant="danger" disabled onPress={jest.fn()} />,
  );
  expect(fillOf('Delete')).toBe(colors.disabledFill);
  expect(screen.getByText('Delete')).toHaveStyle({color: colors.onDisabled});
  expect(screen.getByRole('button', {name: 'Delete'})).toBeDisabled();
});

it('a primary button is an ink fill with an onInk label', async () => {
  await renderWithTheme(<PrimaryButton colors={colors} buttonTitle="Save" onPress={jest.fn()} />);
  expect(fillOf('Save')).toBe(colors.primaryText);
  expect(screen.getByText('Save')).toHaveStyle({color: colors.onInk});
});

it('a disabled primary button draws disabledFill and onDisabled, and does not fire', async () => {
  const onPress = jest.fn();
  await renderWithTheme(<PrimaryButton colors={colors} buttonTitle="Add" disabled onPress={onPress} />);
  expect(fillOf('Add')).toBe(colors.disabledFill);
  expect(screen.getByText('Add')).toHaveStyle({color: colors.onDisabled});
  expect(screen.getByRole('button', {name: 'Add'})).toBeDisabled();
});

it('a loading primary button is disabled the same way', async () => {
  await renderWithTheme(<PrimaryButton colors={colors} buttonTitle="Add" loading onPress={jest.fn()} />);
  expect(fillOf('Add')).toBe(colors.disabledFill);
});

it('a secondary button sits on controlFill, so it shows on a card', async () => {
  await renderWithTheme(<PrimaryButton colors={colors} buttonTitle="Cancel" variant="secondary" onPress={jest.fn()} />);
  expect(fillOf('Cancel')).toBe(colors.controlFill);
  expect(screen.getByText('Cancel')).toHaveStyle({color: colors.primaryText});
});

it('a dangerText button has no fill and a danger label', async () => {
  await renderWithTheme(
    <PrimaryButton colors={colors} buttonTitle="Delete" variant="dangerText" onPress={jest.fn()} />,
  );
  expect(fillOf('Delete')).toBe('transparent');
  expect(screen.getByText('Delete')).toHaveStyle({color: colors.danger});
});

// CU1 (design audit 2026-12): a button as wide as its label had no side padding, so its box was the glyph.
// manual-2026-12 F157: a full-width button had none either, so at the largest text its wrapped label ran
// flush to the left edge; it keeps the same side padding and centres every line of its label.
const innerStyle = (label: string) => {
  const inner = screen.getByRole('button', {name: label}).children[0];
  return typeof inner === 'string' || inner === undefined ? {} : StyleSheet.flatten(inner.props['style']);
};

it('a button as wide as its label pads its sides', async () => {
  await renderWithTheme(<PrimaryButton colors={colors} buttonTitle="Add" fullWidth={false} onPress={jest.fn()} />);
  expect(innerStyle('Add')).toMatchObject({paddingHorizontal: 16});
});

it('keeps side padding and centres a wrapped label on a full-width button', async () => {
  const title = 'Save and start reminding me every month';
  await renderWithTheme(<PrimaryButton colors={colors} buttonTitle={title} onPress={jest.fn()} />);
  expect(innerStyle(title)).toMatchObject({width: '100%', paddingHorizontal: 16});
  expect(StyleSheet.flatten(screen.getByText(title).props['style'])).toMatchObject({textAlign: 'center'});
});
