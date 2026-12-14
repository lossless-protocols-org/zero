/**
 * E-11 (N-76): at the largest text the Undo label was cut by a fixed 36 pt
 * height. The button is at least 36 tall and grows with its label.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {UndoBar} from '../../../../src/ui/molecules/UndoBar';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

it('E-11 the Undo button has a least height, not a fixed one', async () => {
  await renderWithTheme(<UndoBar message="Deleted" undoLabel="Undo deleting" onUndo={jest.fn()} bottom={80} />);
  const style = StyleSheet.flatten(screen.getByRole('button', {name: 'Undo deleting'}).props['style']);
  expect(style.height).toBeUndefined();
  expect(style.minHeight).toBe(36);
});
