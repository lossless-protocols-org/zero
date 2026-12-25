import {Alert} from 'react-native';
import {createExpense} from '../../data/services/expenseService';
import {EntryAccountError} from '../../data/services/accountService';
import {getAllUsers} from '../../data/services/userService';
import {getCurrencyByUserId} from '../../data/services/currencyService';
import {getAllCategoriesByUserId} from '../../data/services/categoryService';
import {createIncome} from '../../data/services/incomeService';
import {ensureYearInCache} from '../../data/services/availableYearsCache';
import {createAmountSchema} from '../../i18n/validationSchema';
import {displayCategoryName} from '../../i18n/displayNames';
import {i18n} from '../../i18n';
import {isIsoDay, isLocalIsoDate, toDayKey} from '../../domain/dates';
import {appendErrorLog} from '../../platform/errorLog';
import {getCurrencyDecimals} from '../../platform/currencyLocale';
import {mergedCategoryOf} from '../../platform/widgetPreferences';
import {readPendingEntries, removePendingEntries} from './bridge';
import {monthKeyOf} from '../../pro/monthStart';

/**
 * Entries made outside the app (2.8, iOS: Siri, Shortcuts, the Action Button,
 * a Control Center control). Those run where zero's JavaScript cannot, so
 * they only queue the entry in the App Group (and redraw the widget with it);
 * the app saves each one here, through the same services as every other
 * entry, the next time it runs. Each keeps the id it was queued under, so a
 * replay after a crash saves it once (createExpense/createIncome `id`).
 */
interface PendingEntry {
  id: string;
  kind: 'expense' | 'income';
  amount: number;
  categoryId: string;
  /** The expense's title or the money in's note; may be empty. */
  title: string;
  /** Local date-time 'YYYY-MM-DDTHH:mm:ss' when it was made. */
  date: string;
  /** "Add again" / "Repeat last": the account the repeated entry was paid from (F34); absent = the default. */
  accountId?: string;
}

/** An expense title is 1–25 characters; a blank one takes the category's name (as the quick-add sheet). */
const TITLE_MAX = 25;
/** Money in's note is at most 50 characters (expenseDescriptionSchema); a longer one is cut (B150). */
const NOTE_MAX = 50;
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;

/** Reads the queue; anything that is not a well-formed entry is left out (and logged). @internal test */
export const parsePendingEntries = (json: string): PendingEntry[] => {
  let list: unknown;
  try {
    list = JSON.parse(json);
  } catch (error) {
    appendErrorLog(error, false);
    return [];
  }
  if (!Array.isArray(list)) {
    return [];
  }
  return list.filter((item): item is PendingEntry => {
    const e = item as Partial<Record<keyof PendingEntry, unknown>> | null; // narrowed field by field below
    const ok =
      !!e &&
      typeof e.id === 'string' &&
      e.id.length > 0 &&
      (e.kind === 'expense' || e.kind === 'income') &&
      typeof e.amount === 'number' &&
      Number.isFinite(e.amount) &&
      e.amount > 0 &&
      typeof e.categoryId === 'string' &&
      typeof e.title === 'string' &&
      typeof e.date === 'string' &&
      LOCAL_DATE_TIME.test(e.date) &&
      (e.accountId === undefined || typeof e.accountId === 'string');
    if (!ok) {
      appendErrorLog(new Error('pending entry dropped: malformed'), false);
    }
    return ok;
  });
};

/**
 * `amount` rounded half away from zero to the currency's `decimals`, without binary drift
 * (1.005 → 1.01), as the native side rounded it when it told the user what was added. The
 * shift is done on the shortest decimal form (as domain/amountExpression's own rounding).
 */
const roundToDecimals = (amount: number, decimals: number): number => {
  const [mantissa = '0', exponent = '0'] = amount.toExponential().split('e');
  return Math.round(Number(`${mantissa}e${Number(exponent) + decimals}`)) / 10 ** decimals;
};

let running: Promise<string[]> | null = null;

/**
 * Saves every queued entry and removes the saved ones from the queue. Never
 * throws; one at a time (a second call joins the first). An amount with more
 * decimals than the currency has is rounded to them, so what the user was
 * told was added is what is saved (B101). An entry that can never be saved
 * (an amount past the currency's largest, a day off the calendar) is dropped,
 * logged and said in an alert; one whose save fails stays queued for the
 * next run.
 *
 * Resolves with the 'YYYY-MM' months it wrote to. Refreshing what screens
 * hold is the caller's (the app shell's): this module writes through the
 * services and never reaches into the store (audit 2026-11-08 §4.6).
 */
export const applyPendingEntries = (): Promise<string[]> => {
  running ??= drain().finally(() => {
    running = null;
  });
  return running;
};

const drain = async (): Promise<string[]> => {
  try {
    const entries = parsePendingEntries(await readPendingEntries());
    if (entries.length === 0) {
      return [];
    }
    const [user] = await getAllUsers();
    if (!user) {
      return []; // before onboarding: keep them until there is someone to save them for
    }
    const currency = await getCurrencyByUserId(user.id);
    const amountSchema = createAmountSchema(currency?.code ?? '');
    const decimals = getCurrencyDecimals(currency?.code ?? '');
    const expenseCategories = (await getAllCategoriesByUserId(user.id, 'expense')).filter(
      c => c.categoryStatus !== false,
    );
    // Every user has an active income category (createUser, the v5 upgrade, a restore; the
    // session bootstrap repairs it if a path ever broke that), so this only reads it.
    const incomeCategories = entries.some(e => e.kind === 'income')
      ? (await getAllCategoriesByUserId(user.id, 'income')).filter(c => c.categoryStatus !== false)
      : [];

    // Each entry leaves the queue the moment it is settled: saved, or dropped because it can
    // never be. The native side adds every QUEUED entry to the widget's figures, so an entry
    // left behind was counted again on every publish, forever (audit 2026-11-08 §3.4), and a
    // saved one still queued was briefly counted twice.
    const settle = (id: string): void => removePendingEntries([id]);
    let dropped = 0;
    const drop = (id: string, why: string): void => {
      appendErrorLog(new Error(`pending entry dropped: ${why}`), false);
      dropped += 1;
      settle(id);
    };
    const months = new Set<string>();
    for (const queued of entries) {
      const entry = {...queued, amount: roundToDecimals(queued.amount, decimals)};
      if (!amountSchema.isValid(entry.amount)) {
        drop(entry.id, 'amount out of range');
        continue;
      }
      // A category merged away since the entry was made: the one it was merged into.
      const categoryId = mergedCategoryOf(entry.categoryId);
      try {
        if (entry.kind === 'income') {
          // A category deleted since the entry was made: the first one still there.
          const category = incomeCategories.find(c => c.id === categoryId) ?? incomeCategories[0];
          const day = toDayKey(entry.date);
          if (!isIsoDay(day)) {
            drop(entry.id, 'not a day');
            continue;
          }
          if (!category) {
            // Repairable (bootstrapSession restores the income category), so kept for the next
            // run rather than dropped: dropping would lose money the user said came in.
            appendErrorLog(new Error('pending entry kept: no active income category yet'), false);
            continue;
          }
          await createIncome(
            user.id,
            {categoryId: category.id, amount: entry.amount, date: day, note: entry.title.trim().slice(0, NOTE_MAX)},
            {id: entry.id},
          );
        } else {
          // The shape check above lets a day off the calendar through; createExpense refuses it, so
          // it can never be saved (a day after today, from a clock change, is kept and saved later).
          if (!isLocalIsoDate(entry.date)) {
            drop(entry.id, 'not a date');
            continue;
          }
          const category = expenseCategories.find(c => c.id === categoryId) ?? expenseCategories[0];
          if (!category) {
            drop(entry.id, 'no active expense category');
            continue;
          }
          const title = (entry.title.trim() || displayCategoryName(category.name, i18n.t.bind(i18n))).slice(
            0,
            TITLE_MAX,
          );
          const accountId = entry.accountId || undefined;
          try {
            await createExpense(user.id, title, entry.amount, '', category.id, entry.date, {id: entry.id, accountId});
          } catch (error) {
            // The repeated entry's account was archived or deleted since: the default takes it, so it
            // is saved rather than queued (and counted on the widget) for ever.
            if (!(accountId && error instanceof EntryAccountError)) {
              throw error;
            }
            await createExpense(user.id, title, entry.amount, '', category.id, entry.date, {id: entry.id});
            // Saved in the background with no one to tell: Diagnostics shows the switch (no amount, no names).
            appendErrorLog(
              new Error('add again: its account can no longer be paid from; saved on the default account'),
              false,
            );
          }
          ensureYearInCache(user.id, Number.parseInt(entry.date.slice(0, 4), 10));
        }
        settle(entry.id);
        // The month the entry belongs to, as the user's month start day cuts it (P11).
        months.add(monthKeyOf(entry.date));
      } catch (error) {
        appendErrorLog(error, false); // a save that failed (disk, lock): stays queued, tried again next time
      }
    }
    if (dropped > 0) {
      // The user was told each of these was added: its going is never only a line in Diagnostics (B101).
      Alert.alert(i18n.t('quickAdd.outsideNotSaved', {count: dropped}));
    }
    return [...months];
  } catch (error) {
    appendErrorLog(error, false);
    return [];
  }
};
