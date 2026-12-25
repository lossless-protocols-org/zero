/**
 * E-11 (N-76): at the largest text a form line's label and choice were cut
 * by a fixed 44 pt height. The line is at least 44 tall and grows.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {EntryLine} from '../../../../src/ui/molecules/EntryLine';
import {renderWithTheme} from '../../../harness/render';

it('E-11 a form line has a least height, not a fixed one', async () => {
  await renderWithTheme(<EntryLine label="Account" value="Harbour Savings" onPress={jest.fn()} />);
  const style = StyleSheet.flatten(screen.getByRole('button', {name: 'Account, Harbour Savings'}).props['style']);
  expect(style.height).toBeUndefined();
  expect(style.minHeight).toBe(44);
});
