/**
 * The sheet's one buy button (owner 2026-12-14), with the chosen plan's terms in full right above
 * it (the stores: terms before the purchase, never behind a tap).
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {BuyBar} from '../../../../../src/features/pro/components/BuyBar';
import {renderWithTheme} from '../../../../harness/render';

const bar = (more: Partial<React.ComponentProps<typeof BuyBar>> = {}) => (
  <BuyBar
    plan="zero Pro Yearly"
    terms="Free for 14 days, then ₹699.00 a year from 28 Dec unless you cancel in Google Play."
    action="Start free trial"
    onPress={() => {}}
    busy={false}
    disabled={false}
    {...more}
  />
);

it('shows the terms and buys on the button, named by its words and then the plan (WCAG 2.5.3)', async () => {
  const onPress = jest.fn();
  await renderWithTheme(bar({onPress}));
  expect(screen.getByText(/^Free for 14 days, then ₹699\.00 a year/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Start free trial, zero Pro Yearly'}));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('cannot be pressed while another purchase is under way', async () => {
  const onPress = jest.fn();
  await renderWithTheme(bar({onPress, disabled: true}));
  await fireEvent.press(screen.getByRole('button', {name: 'Start free trial, zero Pro Yearly'}));
  expect(onPress).not.toHaveBeenCalled();
});

it('says it is busy while its purchase runs', async () => {
  await renderWithTheme(bar({busy: true}));
  expect(screen.getByRole('button').props['accessibilityState']).toMatchObject({busy: true, disabled: true});
});

it('is a full 52 tall at least, with no fixed height, so its label is never cut at large text', async () => {
  await renderWithTheme(bar());
  const style = StyleSheet.flatten(screen.getByRole('button').props['style']);
  expect(style.height).toBeUndefined();
  expect(style.minHeight).toBe(52);
});
