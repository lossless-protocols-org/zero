/** The longest month name shown alone; a longer one (a long locale) takes the short form. */
const NAME_MAX = 10;

/**
 * What a period's title shows (P4-H7, N-32): the month name alone in the
 * current year when it is short enough, else the short form ("Nov 2025").
 * PeriodTitle draws it and useMonthView puts it in sentences, from this one rule.
 */
export const shownPeriodName = (period: {name: string; shortLabel: string; isCurrentYear: boolean}): string =>
  period.isCurrentYear && period.name.length <= NAME_MAX ? period.name : period.shortLabel;
