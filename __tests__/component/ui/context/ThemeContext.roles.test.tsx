/**
 * Colour roles (design audit 2026-12, B1 spec C; X2, X3, X5, X6, X7). Callers
 * pick a colour by what it means (positive, owed, attention, danger …), never
 * by hue. Both palettes define every role. D-C: the dark `positive` is the
 * calmer olive #A3C46A with black labels on its fill. `onInk` is the old
 * `buttonText`, renamed: the label on an ink fill.
 */
import React from 'react';
import {act, renderHook} from '@testing-library/react-native';
import {ThemeProvider, useTheme, type ThemeColors} from '../../../../src/ui/context/ThemeContext';

const ROLES = [
  'positive',
  'positiveFill',
  'onPositiveFill',
  'owed',
  'attention',
  'danger',
  'onDanger',
  'error',
  'divider',
  'controlFill',
  'disabledFill',
  'onDisabled',
  'onInk',
  'scrim',
] as const satisfies ReadonlyArray<keyof ThemeColors>;

const palettes = async (): Promise<{light: ThemeColors; dark: ThemeColors}> => {
  const {result} = await renderHook(() => useTheme(), {
    wrapper: ({children}: {children: React.ReactNode}) => <ThemeProvider>{children}</ThemeProvider>,
  });
  await act(() => result.current.setThemeMode('light'));
  const light = result.current.colors;
  await act(() => result.current.setThemeMode('dark'));
  const dark = result.current.colors;
  await act(() => result.current.setThemeMode('system'));
  return {light, dark};
};

it('both palettes define every role', async () => {
  const {light, dark} = await palettes();
  for (const role of ROLES) {
    expect([role, typeof light[role], light[role] === '']).toEqual([role, 'string', false]);
    expect([role, typeof dark[role], dark[role] === '']).toEqual([role, 'string', false]);
  }
});

it('onInk is the old buttonText: white on the light ink, black on the dark one', async () => {
  const {light, dark} = await palettes();
  expect(light.onInk).toBe('#FFFFFF');
  expect(dark.onInk).toBe('#000000');
});

it('uses the ruled values: calmer dark olive (D-C) and the darker light danger text', async () => {
  const {light, dark} = await palettes();
  expect(dark.positive).toBe('#A3C46A');
  expect(dark.positiveFill).toBe('#A3C46A');
  expect(dark.onPositiveFill).toBe('#000000');
  expect(light.danger).toBe('#B3261E');
  expect(light.positive).toBe('#56702C');
  expect(light.error).toBe(light.danger);
  expect(dark.error).toBe(dark.danger);
});

it('no caller can reach a hue by name any more', async () => {
  const {light} = await palettes();
  for (const hue of ['accentGreen', 'accentOrange', 'accentRed', 'buttonText']) {
    expect(Object.keys(light)).not.toContain(hue);
  }
});
