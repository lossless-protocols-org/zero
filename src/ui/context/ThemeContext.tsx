import React, {createContext, useContext, useLayoutEffect, useMemo, type ReactNode} from 'react';
import {Appearance, useColorScheme} from 'react-native';
import {createMmkvPreference, oneOf} from '../../platform/mmkvPreference';
import {usePreference} from '../hooks/usePreference';

export type ThemeMode = 'light' | 'dark' | 'system';
type ResolvedTheme = 'light' | 'dark';

/**
 * The palette, by role (design audit 2026-12, B1 spec C). Pick a colour by
 * what it means, never by hue: held / money in / Kept is `positive`, below
 * zero / you owe is `owed`, needs-you / over budget is `attention`, a verb
 * that removes data is `danger`. The hexes are pending the owner's brand
 * ruling (M31): each role changes in one place here.
 */
export interface ThemeColors {
  primaryBackground: string;
  primaryText: string;
  secondaryBackground: string;
  secondaryText: string;
  /** @deprecated Last caller: the AddFab person/debt ink, which D-O rebuilds as a solid ink button. */
  accentBlue: string;
  containerColor: string;
  cardBackground: string;
  secondaryContainerColor: string;
  secondaryAccent: string;
  iconContainer: string;
  sameBlack: string;
  sameWhite: string;
  lightAccent: string;
  /** The resting edge of an input, and a switch's off track: 3:1 against page and card (M31). */
  inputBorder: string;
  /** Role: text, glyphs and marks for held money, money in, Kept, a chosen option, a switch that is on. */
  positive: string;
  /** Role: a filled positive surface (month pill, Undo, the light Home card). Never a hero card in dark (D-C). */
  positiveFill: string;
  /** Role: the label on a `positiveFill`, 4.5:1 or more. */
  onPositiveFill: string;
  /** Role: below zero, you owe. */
  owed: string;
  /** Role: needs you, over budget, a warning. */
  attention: string;
  /** Role: only verbs that remove data (dialog confirm, delete, remove), as a fill or as text. */
  danger: string;
  /** Role: the label on a `danger` fill, 4.5:1 or more. */
  onDanger: string;
  /** Role: field and load errors. */
  error: string;
  /** Role: the hairline between rows of a grouped list. */
  divider: string;
  /** Role: unselected chips and segments, the sheet close button, the secondary button. */
  controlFill: string;
  /** Role: a disabled filled button (WCAG-exempt; its label is kept legible, about 4:1). */
  disabledFill: string;
  /** Role: the label on a `disabledFill`. */
  onDisabled: string;
  /** Role: the label on an ink (`primaryText`) fill: a primary button, a chosen chip (was `buttonText`). */
  onInk: string;
  /** Role: the backdrop behind a dialog or sheet (an rgba value, not a hex). */
  scrim: string;
  /**
   * Role: the Reports heatmap's four levels of a day's spending, least to most
   * (RP4, design audit 2026-12). Solid, not an alpha ramp: each step is 1.5:1
   * or more from the one before (and step 1 from an empty day); `primaryText`
   * reads on steps 1–2 and `onPositiveFill` on steps 3–4, 4.5:1 or more.
   */
  heat1: string;
  heat2: string;
  heat3: string;
  heat4: string;
}

const LightColors: ThemeColors = {
  primaryBackground: '#FAFAF8',
  primaryText: '#1A1A1A',
  secondaryBackground: '#E4E9D8',
  secondaryText: '#505050',
  accentBlue: '#1E90FF',
  containerColor: '#ECEEE7',
  cardBackground: '#E8EAE3',
  secondaryContainerColor: '#E4E9D8',
  iconContainer: '#E4E9D8',
  secondaryAccent: '#EEEFE9',
  sameBlack: '#000000',
  sameWhite: '#FAFBF7',
  lightAccent: '#F5F6F2',
  inputBorder: '#85857F',
  positive: '#56702C',
  positiveFill: '#5F7A2F',
  onPositiveFill: '#FFFFFF',
  owed: '#A8402F',
  attention: '#8F5500',
  danger: '#B3261E',
  onDanger: '#FFFFFF',
  error: '#B3261E',
  divider: '#CFD3C6',
  controlFill: '#D9DDD0',
  disabledFill: '#DDE1D5',
  onDisabled: '#6B6B66',
  onInk: '#FFFFFF',
  scrim: 'rgba(0, 0, 0, 0.45)',
  heat1: '#AFCD7C',
  heat2: '#82A841',
  heat3: '#607C30',
  heat4: '#495E24',
};

// Dark: the calmer olive accent (D-C), so no bright green fills a card.
// controlFill is #404040, not the spec's #333333: the dialog card is
// secondaryAccent #333333 in dark, and Cancel must show on it.
const DarkColors: ThemeColors = {
  primaryBackground: '#0F0F0F',
  primaryText: '#FFFFFF',
  secondaryBackground: '#333333',
  secondaryText: '#CCCCCC',
  accentBlue: '#1E90FF',
  containerColor: '#1f1f1f',
  cardBackground: '#262626',
  secondaryContainerColor: '#1f1f1f',
  secondaryAccent: '#333333',
  iconContainer: '#313131',
  sameBlack: '#000000',
  sameWhite: '#FAFBF7',
  lightAccent: '#313131',
  inputBorder: '#8A8A8A',
  positive: '#A3C46A',
  positiveFill: '#A3C46A',
  onPositiveFill: '#000000',
  owed: '#FF7A66',
  attention: '#FFA500',
  danger: '#FF7A66',
  onDanger: '#000000',
  error: '#FF7A66',
  divider: '#3A3A3A',
  controlFill: '#404040',
  disabledFill: '#2A2A2A',
  onDisabled: '#8A8A8A',
  onInk: '#000000',
  scrim: 'rgba(0, 0, 0, 0.6)',
  heat1: '#435722',
  heat2: '#5C762F',
  heat3: '#76983C',
  heat4: '#96BC55',
};

interface ThemeContextType {
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  colors: ThemeColors;
  isDark: boolean;
  setThemeMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

interface ThemeProviderProps {
  children: ReactNode;
}

const themePreference = createMmkvPreference<ThemeMode>(
  'themePreference',
  oneOf(['light', 'dark', 'system']),
  'system',
);

/** The stored mode, read before React mounts (index.js applies it before the first frame). */
export const storedThemeMode = (): ThemeMode => themePreference.get();

/**
 * Native views (the date picker, the Android nav bar, the quick-add window)
 * follow the in-app theme, not only the OS (X4, D-C). Always the STORED mode:
 * System is 'auto', so the OS is followed again. Passing the resolved theme
 * would feed back through useColorScheme() and pin System to one value.
 */
export const applyNativeColorScheme = (mode: ThemeMode): void =>
  Appearance.setColorScheme(mode === 'system' ? 'auto' : mode);

export const ThemeProvider: React.FC<ThemeProviderProps> = ({children}) => {
  const systemColorScheme = useColorScheme();
  const themeMode = usePreference(themePreference);

  const resolvedTheme: ResolvedTheme = useMemo(() => {
    if (themeMode === 'system') {
      return systemColorScheme === 'dark' ? 'dark' : 'light';
    }
    return themeMode;
  }, [themeMode, systemColorScheme]);

  const colors = useMemo(() => {
    return resolvedTheme === 'dark' ? DarkColors : LightColors;
  }, [resolvedTheme]);

  const isDark = resolvedTheme === 'dark';

  useLayoutEffect(() => {
    applyNativeColorScheme(themeMode);
  }, [themeMode]);

  // No Appearance listener needed: useColorScheme() above already re-renders
  // this provider when the system theme changes.

  const setThemeMode = themePreference.set;

  const value = useMemo(
    () => ({
      themeMode,
      resolvedTheme,
      colors,
      isDark,
      setThemeMode,
    }),
    [themeMode, resolvedTheme, colors, isDark, setThemeMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

export const useThemeColors = (): ThemeColors => {
  const {colors} = useTheme();
  return colors;
};
