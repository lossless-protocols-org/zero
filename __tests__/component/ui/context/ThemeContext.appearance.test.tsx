/**
 * Native views follow the in-app theme (design audit 2026-12, X4, D-C; B1
 * shared spec F). ThemeProvider hands the STORED mode to
 * `Appearance.setColorScheme` (System → 'auto', so the OS is followed again;
 * never the resolved theme, which would pin System to one value), and again
 * on every change. index.js applies the stored mode once before the first
 * frame, through `storedThemeMode` and `applyNativeColorScheme`.
 */
import React from 'react';
import {Appearance} from 'react-native';
import {act, renderHook} from '@testing-library/react-native';
import {
  ThemeProvider,
  applyNativeColorScheme,
  storedThemeMode,
  useTheme,
} from '../../../../src/ui/context/ThemeContext';

let setColorScheme: jest.SpyInstance;
beforeEach(() => {
  setColorScheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
});
afterEach(() => setColorScheme.mockRestore());

const mount = () =>
  renderHook(() => useTheme(), {
    wrapper: ({children}: {children: React.ReactNode}) => <ThemeProvider>{children}</ThemeProvider>,
  });

it('hands the stored mode to the native side, and again on each change', async () => {
  const {result} = await mount();
  await act(() => result.current.setThemeMode('system'));
  expect(setColorScheme).toHaveBeenLastCalledWith('auto');
  await act(() => result.current.setThemeMode('dark'));
  expect(setColorScheme).toHaveBeenLastCalledWith('dark');
  await act(() => result.current.setThemeMode('light'));
  expect(setColorScheme).toHaveBeenLastCalledWith('light');
  await act(() => result.current.setThemeMode('system'));
  expect(setColorScheme).toHaveBeenLastCalledWith('auto');
});

it('reads the stored mode for the first frame and maps System to auto', async () => {
  const {result} = await mount();
  await act(() => result.current.setThemeMode('dark'));
  expect(storedThemeMode()).toBe('dark');
  setColorScheme.mockClear();
  applyNativeColorScheme(storedThemeMode());
  expect(setColorScheme).toHaveBeenCalledWith('dark');
  applyNativeColorScheme('system');
  expect(setColorScheme).toHaveBeenLastCalledWith('auto');
  await act(() => result.current.setThemeMode('system'));
});
