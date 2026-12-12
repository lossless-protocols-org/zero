/**
 * H17 (design audit 2026-12, owner ruling D-O): every screen's + button is a
 * solid ink fill with a white (`onInk`) plus, 56 dp, whatever it adds. It was
 * a pale tile with the plus in green, blue or ink by kind (and the deprecated
 * `accentBlue`). This also settles D9's colour.
 */
import React from 'react';
import {Pressable, StyleSheet, Text} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {AddFab} from '../../../../src/ui/atoms/AddFab';
import {useUndo} from '../../../../src/ui/context/UndoContext';
import {renderInApp, renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const KINDS = ['expense', 'income', 'person', 'debt', 'category', 'account', 'rule'] as const;

it.each(KINDS)('the %s + button is ink with a white plus, 56 dp, a named button', async kind => {
  const colors = await themeColors();
  await renderWithTheme(<AddFab kind={kind} onPress={jest.fn()} label="Add spent" colors={colors} />);
  const button = screen.getByRole('button', {name: 'Add spent'});
  const style = StyleSheet.flatten(button.props['style']);
  expect(style.backgroundColor).toBe(colors.primaryText);
  expect(style.width).toBe(56);
  expect(style.height).toBe(56);
  // The plus glyph (an svg drawn in its stroke colour).
  const glyph = screen.container.queryAll(node => node.props['className'] === 'lucide lucide-plus');
  expect(glyph.map(node => node.props['stroke'])).toEqual([colors.onInk]);
});

// F81 (I-027, owner ruling C22): the + used to vanish for the 8 s the undo strip showed; it now lifts above it.
it('stays reachable above the undo strip while a delete waits', async () => {
  const colors = await themeColors();
  const Screen = () => {
    const {offer} = useUndo();
    return (
      <>
        <Pressable
          onPress={() =>
            offer({message: 'Deleted', undoLabel: 'Undo deleting', announce: '', onFailed: async () => undefined})
          }>
          <Text>delete</Text>
        </Pressable>
        <AddFab kind="expense" onPress={jest.fn()} label="Add spent" colors={colors} />
      </>
    );
  };
  await renderInApp(<Screen />);
  const lift = () =>
    StyleSheet.flatten(screen.getByRole('button', {name: 'Add spent'}).parent?.props['style'])?.marginBottom ?? 0;
  expect(lift()).toBe(0);
  await fireEvent.press(screen.getByText('delete'));
  expect(screen.getByTestId('undo-card')).toBeTruthy();
  // Shown (not display none), and lifted past the strip's own height.
  expect(screen.getByRole('button', {name: 'Add spent'})).toBeOnTheScreen();
  expect(lift()).toBeGreaterThan(56);
});
