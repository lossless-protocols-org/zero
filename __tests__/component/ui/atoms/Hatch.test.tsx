/**
 * The one diagonal hatch (owner walk 2026-12-12, Coming up r2): "striped =
 * planned". The budget meter's bills part drew it first; planned rows reuse
 * it. Plain views, slanted 20°, 3 wide with a 5 gap, laid out once the
 * surface is measured, and bled far enough that a wide row's corners stay
 * covered after the turn.
 */
import React from 'react';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {Hatch, hatchBleed} from '../../../../src/ui/atoms/Hatch';
import {renderWithTheme} from '../../../harness/render';

/** The hatch is hidden from screen readers (it says nothing); the queries look for it anyway. */
const HIDDEN = {includeHiddenElements: true};

const flat = (style: unknown): ViewStyle => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

const layout = (width: number, height: number) => ({nativeEvent: {layout: {x: 0, y: 0, width, height}}});

it('draws slanted stripes of the given ink, enough to cross the measured surface', async () => {
  await renderWithTheme(<Hatch color="#123456" opacity={0.5} testID="hatch" />);
  await fireEvent(screen.getByTestId('hatch', HIDDEN), 'layout', layout(360, 52));
  const band = flat(screen.getByTestId('hatch-stripes', HIDDEN).props['style']);
  expect(band.opacity).toBe(0.5);
  expect(band.transform).toEqual([{rotate: '20deg'}]);
  const stripes = screen.getAllByTestId('hatch-stripe', HIDDEN);
  const bleed = hatchBleed(360, 52);
  expect(stripes.length).toBeGreaterThanOrEqual((360 + 2 * bleed) / 8);
  expect(flat(stripes[0]!.props['style'])).toMatchObject({width: 3, backgroundColor: '#123456'}); // length checked above
  expect(screen.getByTestId('hatch', HIDDEN).props['pointerEvents']).toBe('none');
});

// The band is turned about its centre: it must reach every corner of the surface it sits on.
it('bleeds far enough that the turned band covers every corner, at any size', () => {
  const turn = (20 * Math.PI) / 180;
  for (const [width, height] of [
    [40, 14],
    [120, 60],
    [360, 52],
    [400, 160],
  ] as const) {
    const bleed = hatchBleed(width, height);
    // A corner, seen in the band's own frame, must lie inside the band.
    const reach = (x: number, y: number) => ({
      across: Math.abs(x * Math.cos(turn) + y * Math.sin(turn)),
      along: Math.abs(-x * Math.sin(turn) + y * Math.cos(turn)),
    });
    for (const [x, y] of [
      [width / 2, height / 2],
      [width / 2, -height / 2],
    ] as const) {
      const corner = reach(x, y);
      expect(corner.across).toBeLessThanOrEqual(width / 2 + bleed);
      expect(corner.along).toBeLessThanOrEqual(height / 2 + bleed);
    }
  }
  // The meter's narrow bills part keeps the bleed it always had.
  expect(hatchBleed(120, 60)).toBe(30);
});
