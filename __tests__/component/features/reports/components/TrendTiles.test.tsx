/**
 * Owner walk 2026-12-12 (Reports ask 4): a tile leads with its icon, in the
 * tile's tone (positive for good, owed for bad, quiet otherwise), hidden from
 * a screen reader, which reads the tile's sentence.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {TrendTiles} from '../../../../../src/features/reports/components/TrendTiles';
import {renderWithTheme, themeColors} from '../../../../harness/render';

it('each tile shows its icon in its tone, out of the screen reader', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <TrendTiles
      tiles={[
        {key: 'a', figure: '74%', words: 'kept', spoken: 'Kept 74%.', tone: 'good', icon: 'piggy-bank'},
        {key: 'b', figure: '₹500', words: 'over', spoken: 'Over by 500.', tone: 'bad', icon: 'alert-triangle'},
        {key: 'c', figure: '−33%', words: 'usual', spoken: 'Down 33%.', icon: 'trending-down'},
      ]}
    />,
  );
  // The glyph is a lucide Svg (the icon box's one child): its stroke is the colour it paints with.
  const color = (key: string): unknown => {
    const [glyph] = screen.getByTestId(`trend-tile-icon-${key}`, {includeHiddenElements: true}).children;
    return typeof glyph === 'object' ? glyph?.props['stroke'] : undefined;
  };
  expect(color('a')).toBe(colors.positive);
  expect(color('b')).toBe(colors.owed);
  expect(color('c')).toBe(colors.secondaryText);
  expect(
    screen.getByTestId('trend-tile-icon-c', {includeHiddenElements: true}).props['importantForAccessibility'],
  ).toBe('no-hide-descendants');
  expect(screen.getByLabelText('Down 33%.')).toBeTruthy();
  expect(screen.queryByText(/[▲▼]/)).toBeNull();
});
