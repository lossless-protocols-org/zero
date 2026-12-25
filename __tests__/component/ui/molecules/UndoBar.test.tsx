/**
 * The undo host's strip (R2, owner ruling D-N): it names what went, on one
 * line, and its Undo is named for a screen reader. Drawn 36 pt tall, the
 * Undo keeps a 44 pt target through hitSlop (M30).
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {UndoBar} from '../../../../src/ui/molecules/UndoBar';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

it('names the row on one line, and its Undo is 44 pt to touch and named', async () => {
  const onUndo = jest.fn();
  await renderWithTheme(
    <UndoBar message="Deleted 'Zepto' ₹223" undoLabel="Undo deleting 'Zepto' ₹223" onUndo={onUndo} bottom={80} />,
  );
  expect(screen.getByText("Deleted 'Zepto' ₹223").props['numberOfLines']).toBe(1);
  const button = screen.getByRole('button', {name: "Undo deleting 'Zepto' ₹223"});
  const slop = button.props['hitSlop'] as {top: number; bottom: number}; // the strip passes an edge object
  expect(36 + slop.top + slop.bottom).toBeGreaterThanOrEqual(44);
  await fireEvent.press(button);
  expect(onUndo).toHaveBeenCalledTimes(1);
});
