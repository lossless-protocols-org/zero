/**
 * One plan of zero Pro, offered as a choice (owner 2026-12-14): its name, the store's price (the
 * largest line, G-08), and the launch note when it has one. Choosing it does not buy it; the
 * sheet's one button does (BuyBar).
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {PlanOption} from '../../../../../src/features/pro/components/PlanOption';
import {renderWithTheme} from '../../../../harness/render';

const option = (more: Partial<React.ComponentProps<typeof PlanOption>> = {}) => (
  <PlanOption
    title="zero Pro Yearly"
    price="₹699.00 a year"
    note="Launch price until 31 Jan 2027."
    selected={false}
    onSelect={() => {}}
    disabled={false}
    {...more}
  />
);
const sizeOf = (text: string): number => StyleSheet.flatten(screen.getByText(text).props['style']).fontSize ?? 0;

it('is a radio named by its plan, its price and its note, and is chosen on a tap', async () => {
  const onSelect = jest.fn();
  await renderWithTheme(option({onSelect}));
  const radio = screen.getByRole('radio', {name: 'zero Pro Yearly, ₹699.00 a year. Launch price until 31 Jan 2027.'});
  expect(radio.props['accessibilityState']).toMatchObject({checked: false});
  await fireEvent.press(radio);
  expect(onSelect).toHaveBeenCalledTimes(1);
});

it('says when it is chosen, by its state and by a mark, not by colour alone', async () => {
  await renderWithTheme(option({selected: true}));
  expect(screen.getByRole('radio').props['accessibilityState']).toMatchObject({checked: true});
  expect(screen.getByTestId('plan-option-dot')).toBeTruthy();
});

it('cannot be changed while a purchase is under way', async () => {
  const onSelect = jest.fn();
  await renderWithTheme(option({onSelect, disabled: true}));
  await fireEvent.press(screen.getByRole('radio'));
  expect(onSelect).not.toHaveBeenCalled();
});

it('G-08: draws the price larger than the plan name and the note', async () => {
  await renderWithTheme(option());
  const price = sizeOf('₹699.00 a year');
  expect(price).toBeGreaterThan(sizeOf('zero Pro Yearly'));
  expect(price).toBeGreaterThan(sizeOf('Launch price until 31 Jan 2027.'));
});

it('the price grows with the text size as amounts do, and is never cut to one line with an ellipsis', async () => {
  await renderWithTheme(option());
  const price = screen.getByText('₹699.00 a year');
  expect(price.props['maxFontSizeMultiplier']).toBe(1.6);
  expect(price.props['numberOfLines']).toBeUndefined();
});

it('a plan with no note draws none', async () => {
  await renderWithTheme(option({note: null}));
  expect(screen.getByRole('radio', {name: 'zero Pro Yearly, ₹699.00 a year'})).toBeTruthy();
});
