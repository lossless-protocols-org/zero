import {useCallback} from 'react';
import {useFreshWhileFocused} from '../../../../ui/hooks/useFreshWhileFocused';
import {useAppDispatch, useAppSelector} from '../../../../store/hooks';
import {fetchBudgetsByMonth, selectCurrentBudget} from '../../../../store/slices/budgetDataSlice';
import {getAppVersion} from '../../../../platform/getVersion';
import {formatMonthLabel, getMonthNames} from '../../../../platform/dateFormat';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useUserName} from '../../../../ui/hooks/useUserName';
import {useMonthNavigation} from '../../../../ui/hooks/useMonthNavigation';
import {useBudgetActions} from '../../../../ui/hooks/useBudgetActions';
import {useSettingsPreferences} from '../../hooks/useSettingsPreferences';
import {useSettingsLinks} from '../../hooks/useSettingsLinks';
import {useDataActions} from '../../hooks/useDataActions';
import {useMonthPeriod} from '../../../../ui/hooks/useMonthStartDay';
import {monthIndexOfKey, periodFor, yearOfKey} from '../../../../domain/period';

/**
 * The Settings screen's state, grouped by section: preferences, the budget
 * for Home's month, outbound links, and data actions. It used to return 33
 * flat fields mixing all four (audit 2026-11-08 §5); each group comes from
 * its own hook in features/settings/hooks.
 */
export const useSettings = () => {
  const dispatch = useAppDispatch();
  const {userName} = useUserName();

  // Settings' budget row edits the month Home and Reports show.
  const {yearMonth, isCurrentMonth} = useMonthNavigation();
  const currentBudget = useAppSelector(state => selectCurrentBudget(state, yearMonth));
  // In the locale's own order ("November 2026", "2026年11月"), not name-then-year assembled here. In full, as
  // Reports names it: the budget sheet both open says one month one way (REP-004).
  const period = useMonthPeriod(yearMonth);
  const monthLabel = formatMonthLabel(period);
  // The budget row names the month as drawn (canvas a-settings: "Spending limit for November"):
  // its name alone in this year, the full label otherwise or when months start on another day.
  const monthIndex = monthIndexOfKey(yearMonth);
  const rowMonth =
    period.start === periodFor(yearMonth).start && yearOfKey(yearMonth) === new Date().getFullYear()
      ? (getMonthNames()[monthIndex] ?? monthLabel)
      : monthLabel;
  const {handleBudgetSave, handleBudgetRemove} = useBudgetActions(yearMonth, monthLabel);

  // Exports read the database at tap time (B8), so nothing is preloaded for them (L2).
  // The categories follow the session (store/followSession); the budget is this screen's own.
  useFreshWhileFocused(
    useCallback(() => {
      void dispatch(fetchBudgetsByMonth(yearMonth));
    }, [dispatch, yearMonth]),
    ['budgets'],
  );

  return {
    appVersion: getAppVersion(),
    colors: useThemeColors(),
    userName,
    preferences: useSettingsPreferences(),
    budget: {
      current: currentBudget,
      monthLabel,
      rowMonth,
      // ST1: the row says it follows Home when Home shows another month than this one.
      isCurrentMonth,
      yearMonth,
      save: handleBudgetSave,
      remove: handleBudgetRemove,
    },
    links: useSettingsLinks(),
    data: useDataActions(),
  };
};
