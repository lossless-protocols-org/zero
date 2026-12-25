import type {ParseKeys, TFunction} from 'i18next';
import type {Cadence, RuleStatus, RuleTarget} from '../../domain/recurrence';

/** A rule's kind, in the same words on the form, the list and its rows (CU2): "Spent", "Money in", "Move". */
export const KIND_LABEL: Record<RuleTarget, ParseKeys> = {
  expense: 'recurring.kindSpent',
  income: 'recurring.kindIn',
  transfer: 'recurring.kindMove',
};

export const CADENCE_LABEL: Record<Cadence, ParseKeys> = {
  monthly: 'recurring.cadenceMonthly',
  weekly: 'recurring.cadenceWeekly',
  yearly: 'recurring.cadenceYearly',
  everyNDays: 'recurring.cadenceEveryNDays',
};

/** The Stepper's buttons for "every N", named with the cadence's unit (CU1). */
export const STEP_LABELS: Record<Cadence, {fewer: ParseKeys; more: ParseKeys}> = {
  monthly: {fewer: 'recurring.fewerMonths', more: 'recurring.moreMonths'},
  weekly: {fewer: 'recurring.fewerWeeks', more: 'recurring.moreWeeks'},
  yearly: {fewer: 'recurring.fewerYears', more: 'recurring.moreYears'},
  everyNDays: {fewer: 'recurring.fewerDays', more: 'recurring.moreDays'},
};

/** "Every month", "Every 2 weeks", "Every 10 days". */
export const scheduleText = (cadence: Cadence, interval: number, t: TFunction): string => {
  switch (cadence) {
    case 'monthly':
      return t('recurring.monthly', {count: interval});
    case 'weekly':
      return t('recurring.weekly', {count: interval});
    case 'yearly':
      return t('recurring.yearly', {count: interval});
    case 'everyNDays':
      return t('recurring.everyNDays', {count: interval});
  }
};

/** "monthly", "every 2 weeks": the end of a rule's line in "Everything that repeats" (board a-comingup). */
export const cadenceWord = (cadence: Cadence, interval: number, t: TFunction): string => {
  switch (cadence) {
    case 'monthly':
      return t('recurring.cadenceWordMonthly', {count: interval});
    case 'weekly':
      return t('recurring.cadenceWordWeekly', {count: interval});
    case 'yearly':
      return t('recurring.cadenceWordYearly', {count: interval});
    case 'everyNDays':
      return t('recurring.cadenceWordDays', {count: interval});
  }
};

/** What a rule's row says instead of its next day, when it is not running. */
export const STATUS_LABEL: Partial<Record<RuleStatus, ParseKeys>> = {
  paused: 'recurring.statusPaused',
  ended: 'recurring.statusEnded',
  needsCategory: 'recurring.statusNeedsCategory',
  needsAccount: 'recurring.statusNeedsAccount',
};

/** The reminder choices the form offers: none, the day itself, or this many days before. */
export const REMIND_CHOICES: ReadonlyArray<number | null> = [null, 0, 1, 2, 3, 7];

/**
 * A move's own colour, for its tile and a planned move's hatch (device feedback 2026-12-12): the
 * palette's steel blue, so a move reads apart from spending and money in. It is one of the category
 * colours, so contrast-check's worst case covers it.
 */
export const MOVE_TINT = '#5585A5';
