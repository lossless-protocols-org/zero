/**
 * Reports' Money-in card (round two, item 2): one bar the size of what came
 * in, split into spent and kept; spending past it is a red end, said in words.
 * Phase 2 (B1 spec C): colours are asserted by role (attention, owed,
 * positiveFill), no longer by hue name.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import {MoneyInStrip} from '../../../../../src/features/reports/components/MoneyInStrip';
import {renderInApp, themeColors} from '../../../../harness/render';
import type {ThemeColors} from '../../../../../src/ui/hooks/useThemeColors';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

let lightColors: ThemeColors;
beforeAll(async () => {
  lightColors = await themeColors();
});

const widthOf = (testID: string): unknown =>
  StyleSheet.flatten(screen.getByTestId(testID, {includeHiddenElements: true}).props['style']).width;

it('splits what came in into spent and kept, as shares of one bar', async () => {
  await renderInApp(<MoneyInStrip colors={lightColors} received={90_000} spent={27_000} refunded={0} />);
  expect(widthOf('money-in-spent')).toBe('30%');
  expect(widthOf('money-in-end')).toBe('70%');
  expect(screen.getByText('reports.kept')).toBeTruthy();
  expect(screen.getByText(/63,000/)).toBeTruthy();
  expect(screen.queryByText('reports.overCameIn')).toBeNull();
});

it('spending past what came in is a red end on the bar, named in words', async () => {
  await renderInApp(<MoneyInStrip colors={lightColors} received={90_000} spent={120_000} refunded={0} />);
  // The bar is as long as the spending: three quarters of it is what came in, the rest is over.
  expect(widthOf('money-in-spent')).toBe('75%');
  expect(widthOf('money-in-end')).toBe('25%');
  expect(
    StyleSheet.flatten(screen.getByTestId('money-in-end', {includeHiddenElements: true}).props['style'])
      .backgroundColor,
  ).toBe(lightColors.owed);
  expect(screen.getByText('reports.overCameIn')).toBeTruthy();
  expect(screen.getByText(/30,000/)).toBeTruthy();
  expect(screen.queryByText('reports.kept')).toBeNull();
});

it('with no money in there is no bar to split', async () => {
  await renderInApp(<MoneyInStrip colors={lightColors} received={0} spent={0} refunded={500} />);
  expect(screen.queryByTestId('money-in-bar')).toBeNull();
});

it('with Pro the card carries the whole sum: value change, Unexplained with the gaps found, and the change in net worth', async () => {
  await renderInApp(
    <MoneyInStrip
      colors={lightColors}
      received={90_000}
      spent={27_000}
      refunded={0}
      gaps={{revaluations: 289, adjustments: -300, grossAdjustments: 500, netWorthChange: 62_989}}
    />,
  );
  expect(screen.getByText('reports.valueChange')).toBeTruthy();
  expect(screen.getByText(/^\+.*289$/)).toBeTruthy();
  expect(screen.getByText('reports.unexplained')).toBeTruthy();
  expect(screen.getByText(/^−.*300$/)).toBeTruthy();
  expect(screen.getByText('reports.grossGaps')).toBeTruthy();
  expect(screen.getByText('reports.netWorthChanged')).toBeTruthy();
  expect(screen.getByText(/^\+.*62,989$/)).toBeTruthy();
});

it('without Pro the card ends at Kept', async () => {
  await renderInApp(<MoneyInStrip colors={lightColors} received={90_000} spent={27_000} refunded={0} />);
  expect(screen.queryByTestId('money-in-gaps')).toBeNull();
  expect(screen.queryByText('reports.netWorthChanged')).toBeNull();
});

// P5-R1 (design audit 2026-12, D-D): with no value change and no check gap at all (gross 0 too),
// the three zero lines are one line; the change in net worth (here Kept alone) stays.
it('P5-R1 all three gap figures at zero read as one line, and net worth changed stays', async () => {
  await renderInApp(
    <MoneyInStrip
      colors={lightColors}
      received={90_000}
      spent={27_000}
      refunded={0}
      gaps={{revaluations: 0, adjustments: 0, grossAdjustments: 0, netWorthChange: 63_000}}
    />,
  );
  expect(screen.getByText('reports.gapNone')).toBeTruthy();
  expect(screen.queryByText('reports.valueChange')).toBeNull();
  expect(screen.queryByText('reports.unexplained')).toBeNull();
  expect(screen.queryByText('reports.grossGaps')).toBeNull();
  expect(screen.getByText('reports.netWorthChanged')).toBeTruthy();
});

it('P5-R1 gaps that cancel out (+300, −300) are still shown in full', async () => {
  await renderInApp(
    <MoneyInStrip
      colors={lightColors}
      received={90_000}
      spent={27_000}
      refunded={0}
      gaps={{revaluations: 0, adjustments: 0, grossAdjustments: 600, netWorthChange: 63_000}}
    />,
  );
  expect(screen.queryByText('reports.gapNone')).toBeNull();
  expect(screen.getByText('reports.grossGaps')).toBeTruthy();
});
