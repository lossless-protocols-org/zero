/**
 * ItemContext (design audit 2026-12, P4-H8): the thing a form acts on, as
 * the form's first content row (Settle, Check balance, Update value, Confirm
 * recurring) in place of a bar subtitle. A 36 tile, the name at body 15, the
 * status at meta 13, and one accessible element.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {ItemContext} from '../../../../src/ui/molecules/ItemContext';
import {renderWithTheme} from '../../../harness/render';

it('reads as one element: the name, then the status', async () => {
  await renderWithTheme(<ItemContext icon="wallet" title="SBI" status="Checked 13 Nov" />);
  const element = screen.getByLabelText('SBI, Checked 13 Nov');
  expect(element.props['accessible']).toBe(true);
  expect(element.props['accessibilityRole']).toBeUndefined(); // not pressable: a heading of the form, not a button
});

it('draws the name at body 15 and the status at meta 13, beside a 36 tile', async () => {
  await renderWithTheme(<ItemContext icon="wallet" title="SBI" status="Checked 13 Nov" />);
  expect(StyleSheet.flatten(screen.getByText('SBI').props['style'])).toMatchObject({fontSize: 15});
  expect(StyleSheet.flatten(screen.getByText('Checked 13 Nov').props['style'])).toMatchObject({fontSize: 13});
  expect(StyleSheet.flatten(screen.getByTestId('row-tile').props['style'])).toMatchObject({width: 36, height: 36});
});

it('lets a long name wrap rather than cut it', async () => {
  await renderWithTheme(<ItemContext title="A very long account name that will not fit on one line" />);
  expect(
    screen.getByText('A very long account name that will not fit on one line').props['numberOfLines'],
  ).toBeUndefined();
});

it('takes a label of its own, and needs no status', async () => {
  await renderWithTheme(<ItemContext title="Rent" accessibilityLabel="Rent, due tomorrow" />);
  expect(screen.getByLabelText('Rent, due tomorrow')).toBeTruthy();
  expect(screen.queryByTestId('item-context-status')).toBeNull();
});
