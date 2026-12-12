/**
 * The row above the category list. Out of reorder mode it held an empty text
 * where the drag hint goes, which VoiceOver kept as a blank element with no
 * description (iOS accessibility audit on the iPhone, 2026-11-09).
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import {ReorderToolbar} from '../../../../../src/features/categories/components/ReorderToolbar';
import {renderWithTheme, themeColors} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

/** Every text the toolbar draws, as the screen reader would meet it. */
const texts = () => screen.container.queryAll(node => node.type === 'Text').map(node => node.props['children']);

const show = async (reordering: boolean, canReorder = true) =>
  renderWithTheme(
    <ReorderToolbar
      reordering={reordering}
      canReorder={canReorder}
      onToggle={jest.fn()}
      colors={await themeColors()}
    />,
  );

it('draws no empty text out of reorder mode, only the Reorder button', async () => {
  await show(false);
  expect(texts()).toEqual(['categories.reorder']);
});

it('shows the drag hint and Done while reordering', async () => {
  await show(true);
  expect(texts()).toEqual(['categories.reorderHint', 'categories.reorderDone']);
});

it('takes no space when there is nothing to reorder (one income category)', async () => {
  await show(false, false);
  expect(screen.toJSON()).toBeNull();
});

// Verify 2026-12-06 §3: the chip's 14 slop reached past its 44 bar, and Android clips a slop at
// the parent, so the target was 44. The bar is at least 48 tall, so the clipped slop still makes 48.
it('the Reorder chip has a 48 tall target inside its bar', async () => {
  await show(false);
  const chip = screen.getByRole('button');
  const bar = StyleSheet.flatten(chip.parent?.props['style']); // the bar holds the chip directly
  expect(Number(bar.minHeight ?? bar.height ?? 0)).toBeGreaterThanOrEqual(48);
});

// F77 (manual-2026-12, A-099): uiautomator measured Reorder at 80 × 27 dp; a slop is not measured.
it('the Reorder button’s own box is at least 48 by 48, the 27 chip drawn inside it', async () => {
  await show(false);
  const button = screen.getByRole('button');
  expect(StyleSheet.flatten(button.props['style'])).toMatchObject({minHeight: 48, minWidth: 48});
  expect(button.props['hitSlop']).toBeUndefined();
  expect(StyleSheet.flatten(screen.getByTestId('reorder-chip').props['style'])).toMatchObject({minHeight: 27});
});

// F78 (R6, iOS AX5): a fixed 48 bar and 27 chip cut the "Reorder" label in half at the largest text.
it('lets the bar and the chip grow with the text: minimum heights, never fixed ones', async () => {
  await show(false);
  const chip = StyleSheet.flatten(screen.getByTestId('reorder-chip').props['style']);
  const bar = StyleSheet.flatten(screen.getByRole('button').parent?.props['style']);
  expect(chip.height).toBeUndefined();
  expect(bar.height).toBeUndefined();
  expect(bar.minHeight).toBeGreaterThanOrEqual(48);
});
