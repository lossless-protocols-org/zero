import type {ThemeMode} from '../../../../ui/context/ThemeContext';
import {SheetManager} from 'react-native-actions-sheet';
import {i18n, applyLocaleOverride} from '../../../../i18n';
import {useBudgetScopes} from '../../../../ui/hooks/useBudgetScopes';
import {useRenameSheet} from '../../../../ui/hooks/useUserName';
import {logRejection} from '../../../../platform/errorLog';
import {navigate} from '../../../../platform/navigationUtils';
import type {useSettings} from './useSettings';

type Settings = ReturnType<typeof useSettings>;

/**
 * Opens the sheets and dialogs the Settings rows lead to. Openers run on a
 * tap, so they are plain functions over the current values.
 */
export const useSettingsSheets = ({preferences, budget}: Pick<Settings, 'preferences' | 'budget'>) => {
  const budgetScopes = useBudgetScopes(budget.yearMonth);
  const {currency, theme, weekStart} = preferences;

  const openBudgetSheet = () => {
    void SheetManager.show('budget-sheet', {
      payload: {
        currencySymbol: currency.symbol,
        currencyCode: currency.code,
        monthLabel: budget.monthLabel,
        scopes: budgetScopes,
        onSave: (amount: number, everyMonth: boolean, categoryId?: string) =>
          logRejection(budget.save(amount, everyMonth, categoryId)),
        onRemove: (isRecurring: boolean, categoryId?: string) => logRejection(budget.remove(isRecurring, categoryId)),
      },
    });
  };

  const openCurrencySheet = () => {
    void SheetManager.show('currency-picker-sheet', {
      payload: {
        // With its code, so the saved currency shows as picked in the grid (it matches by code).
        selectedCurrency: {code: currency.code, name: currency.name, symbol: currency.symbol},
        onSelect: (picked: {code: string; name: string; symbol: string}) => {
          logRejection(currency.update(picked));
        },
      },
    });
  };

  // Protocol R4: disclose the irreducible residue in plain language, in-app,
  // rather than only on the website.
  // P5-B1: a page of its own now, not a dialog of 108 words.
  const openNoiseFloor = () => navigate('WhatLeavesScreen');

  const openWeekStartPicker = () => {
    void SheetManager.show('week-start-picker-sheet', {
      payload: {current: weekStart.day, onSelect: weekStart.select},
    });
  };

  const openThemePicker = () => {
    void SheetManager.show('theme-picker-sheet', {
      payload: {
        currentTheme: theme.mode,
        onSelect: (mode: ThemeMode) => {
          logRejection(theme.select(mode));
        },
      },
    });
  };

  const openLanguagePicker = () => {
    void SheetManager.show('language-picker-sheet', {
      payload: {
        currentLanguage: i18n.language,
        onSelect: (lang: string) => {
          applyLocaleOverride(lang === 'en' ? null : lang);
        },
      },
    });
  };

  return {
    openBudgetSheet,
    openCurrencySheet,
    openNoiseFloor,
    openWeekStartPicker,
    openThemePicker,
    // The same rename flow as the Home header's avatar (useUserName).
    openNameSheet: useRenameSheet(),
    openLanguagePicker,
  };
};
