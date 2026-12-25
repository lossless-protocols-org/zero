import {useCallback, useMemo, useState} from 'react';
import {useTranslation} from 'react-i18next';
import type {ParseKeys} from 'i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {createRule, type RuleFields} from '../../data/services/recurringService';
import {formatDate, shiftIsoDay, todayIsoDay} from '../../domain/dates';
import type {IsoDay} from '../../domain/types';
import {firstIndexOnOrAfter, occurrence, type Cadence, type Recurrence} from '../../domain/recurrence';
import {formatDisplayDate, getWeekdayNames} from '../../platform/dateFormat';
import {rerunProducers} from '../../pro/producers';
import {useProFeature} from './useProFeature';

/** The four answers the add form's Repeat row offers (board a-add-repeat). */
export type RepeatChoice = 'never' | 'weekly' | 'monthly' | 'yearly';

export const REPEAT_CHOICES: readonly RepeatChoice[] = ['never', 'weekly', 'monthly', 'yearly'];

const MONTHLY_ON: Record<'one' | 'two' | 'few' | 'other', ParseKeys> = {
  one: 'transaction.repeatMonthlyOnOne',
  two: 'transaction.repeatMonthlyOnTwo',
  few: 'transaction.repeatMonthlyOnFew',
  other: 'transaction.repeatMonthlyOnOther',
};

/**
 * Which ordinal form a day of the month takes in `language` ("22nd": two).
 * Through Intl where the engine has it; where it does not (Hermes has no
 * Intl.PluralRules), English's rule, and "other" for any other language.
 */
const ordinalOf = (day: number, language: string): keyof typeof MONTHLY_ON => {
  if (typeof Intl.PluralRules === 'function') {
    const form = new Intl.PluralRules(language, {type: 'ordinal'}).select(day);
    return form === 'one' || form === 'two' || form === 'few' ? form : 'other';
  }
  if (!language.startsWith('en') || (day % 100 >= 11 && day % 100 <= 13)) {
    return 'other';
  }
  return day % 10 === 1 ? 'one' : day % 10 === 2 ? 'two' : day % 10 === 3 ? 'few' : 'other';
};

const recurrenceOf = (cadence: Cadence, day: IsoDay, endDate: IsoDay | null): Recurrence => ({
  cadence,
  interval: 1,
  startDate: day,
  endDate,
});

/**
 * The next day a repeating entry makes its own entry after this one: one step
 * after its day, or, for a back-dated entry, the first one after `today` (the
 * ones in between are made when it is saved: saveRepeating, MOVE-1). Spent,
 * Money in and the Move form all say this day (B103).
 */
export const nextRepeatOf = (day: string, cadence: Cadence, today: string): IsoDay => {
  const recurrence = {cadence, interval: 1, startDate: day, endDate: null};
  return occurrence(recurrence, firstIndexOnOrAfter(recurrence, 1, shiftIsoDay(today, 1)));
};

/**
 * The Repeat row of the add forms (Spent and Money in; canvas 2026-11-21,
 * boards a-add, a-add-repeat, a-add-in). Pro only (`recurring`): without it
 * the row does not exist. A repeat is hidden until tapped (system design
 * §9.1). `day` is the entry's day: the rule's first day is that day, so the
 * entry itself is its first occurrence.
 */
export const useRepeat = (day: IsoDay) => {
  const {t, i18n} = useTranslation();
  const shown = useProFeature('recurring');
  const [choice, setChoice] = useState<RepeatChoice>('never');
  const [open, setOpen] = useState(false);
  const [endDate, setEndDate] = useState<IsoDay | null>(null);
  const cadence: Cadence | null = choice === 'never' ? null : choice;

  /** "Every month, on the 22nd", or "Never". */
  const summary = useMemo(() => {
    switch (choice) {
      case 'never':
        return t('transaction.repeatNever');
      case 'weekly':
        return t('transaction.repeatWeeklyOn', {
          weekday: getWeekdayNames()[new Date(`${day}T12:00:00`).getDay()] ?? '',
        });
      case 'monthly': {
        const date = Number(day.slice(8, 10));
        return t(MONTHLY_ON[ordinalOf(date, i18n.language)], {day: date});
      }
      case 'yearly':
        return t('transaction.repeatYearlyOn', {date: formatDisplayDate(day, 'dayMonth')});
    }
  }, [choice, day, t, i18n.language]);

  /** The collapsed row's value: "Never", "Every month". */
  const short = useMemo(() => {
    switch (choice) {
      case 'never':
        return t('transaction.repeatNever');
      case 'weekly':
        return t('recurring.weekly', {count: 1});
      case 'monthly':
        return t('recurring.monthly', {count: 1});
      case 'yearly':
        return t('recurring.yearly', {count: 1});
    }
  }, [choice, t]);

  /**
   * The next day still to come (B103): the rule's second occurrence, or for a back-dated entry the
   * first one after today (the ones up to today are made on Save). Null when it does not repeat or
   * ends first.
   */
  const next = useMemo((): IsoDay | null => {
    if (cadence === null) {
      return null;
    }
    const upcoming = nextRepeatOf(day, cadence, todayIsoDay());
    return endDate !== null && upcoming > endDate ? null : upcoming;
  }, [cadence, day, endDate]);

  /**
   * The "Ends" row (F18): picks the last day, from the rule's second occurrence on (a back-dated
   * repeat may end before today). With one set, the picker opens on it and offers "No end date"
   * to clear it.
   */
  const pickEnd = useCallback(() => {
    void SheetManager.show('date-picker-sheet', {
      payload: {
        selectedDate: endDate === null ? undefined : `${endDate}T00:00:00`,
        minDate: new Date(`${cadence === null ? day : occurrence(recurrenceOf(cadence, day, null), 1)}T00:00:00`),
        onSelect: (date: Date) => setEndDate(formatDate(date) as IsoDay), // formatDate's default shape is YYYY-MM-DD
        ...(endDate === null ? {} : {clearLabel: t('transaction.noEndDate'), onClear: () => setEndDate(null)}),
      },
    });
  }, [endDate, cadence, day, t]);

  return {
    shown,
    open,
    setOpen,
    choice,
    setChoice,
    cadence,
    endDate,
    pickEnd,
    summary,
    short,
    next,
    /** The entry is saved through a rule. */
    repeats: shown && cadence !== null,
  };
};

export type RepeatState = ReturnType<typeof useRepeat>;

/**
 * Saves a repeating entry as the services save any rule: the rule starts on
 * the entry's day, and its due occurrences, that day's first, are made by
 * the recurring service as rows linked to it (so the first one is the entry
 * itself, never a second copy). Days after it and on or before today are
 * made too, as "Add them" would, in the rule's own batch (a failed save
 * leaves nothing, so trying again cannot make two rules); later ones stay a
 * plan until their day.
 * Spent, money in and a move between two accounts (MOVE-1) all save this way.
 */
export const saveRepeating = async (
  userId: string,
  fields: Omit<RuleFields, 'cadence' | 'interval' | 'startDate' | 'endDate' | 'remindDaysBefore' | 'toAccountId'> & {
    /** A repeating move's other account; none for spent or money in. */
    toAccountId?: string;
  },
  repeat: {cadence: Cadence; day: IsoDay; endDate: IsoDay | null},
): Promise<void> => {
  await createRule(
    userId,
    {
      ...fields,
      toAccountId: fields.toAccountId ?? null,
      cadence: repeat.cadence,
      interval: 1,
      startDate: repeat.day,
      endDate: repeat.endDate,
      remindDaysBefore: null,
    },
    repeat.day,
    {makeDueThrough: todayIsoDay()},
  );
  await rerunProducers();
};
