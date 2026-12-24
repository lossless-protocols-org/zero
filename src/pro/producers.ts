import {observeTables} from '../data/services/tableChanges';
import {getAllUsers} from '../data/services/userService';
import {getUpcoming, materialiseDue} from '../data/services/recurringService';
import {todayIsoDay} from '../domain/dates';
import {isPro} from './entitlement';
import {getEntitlement} from './entitlementStore';
import {reconcile, registerProducer} from './reconcile';
import type {Entitlement} from './schema';
import {planReminders, scheduleReminders, type ReminderText} from './reminders';
import {setRecurringState} from './recurringState';

/**
 * The producers of plan P9 (ZERO_3.0_ENTITLEMENT.md §5), each told the
 * entitlement on every cold start, return to the foreground and change (L4):
 *
 * - `recurringMaterialiser`: with Pro, makes each rule's due occurrence and
 *   notes what waits for the user; without it, makes nothing (rules keep
 *   their next run, and are asked about when Pro returns).
 * - `reminders`: with Pro, the reminders of what is coming are the ones
 *   pending (none after a certain end of Pro); without it, none are.
 *
 * Both are safe to run any number of times with the same entitlement.
 *
 * They also follow the two tables a write can change them through without a
 * rule action (audit 2026-12-24, B140): `categories` (an archived category
 * stops its rules; a renamed one renames an untitled rule's reminder) and
 * `recurring_rules` (deleting the entry a Paid made reopens the bill). Such a
 * write starts one pass, with Pro only; the materialiser's own writes do not.
 */

/**
 * How far ahead reminders are planned: the longest reminder (30 days) and a month of occurrences
 * after it. Each rule's first occurrence past that is planned too (B171): a yearly bill is further
 * off than any window worth walking day by day, and zero may not be opened again before it.
 */
const REMINDER_HORIZON_DAYS = 62;

/**
 * When Pro certainly ends: a subscription that will not renew, at the end of
 * its paid period (the App Store says when; Google Play's client does not).
 * Pro that ends while zero is closed runs no code to cancel anything, so no
 * reminder is planned past this. Null: no known end (a renewal moves it on).
 */
const certainEndOf = (entitlement: Entitlement): number | null =>
  entitlement.willRenew === false ? entitlement.expiresAtMs : null;

/** The one user of this install, or null before onboarding. */
const userIdNow = async (): Promise<string | null> => (await getAllUsers())[0]?.id ?? null;

let started = false;

/** True while the materialiser writes: its own rows and rule moves must not start another pass. */
let making = false;

/** Rows the rules made for each user since `takeRowsMadeByRules` last asked for that user. */
const madeByRules = new Map<string, number>();

/**
 * How many rows the rules have made for `userId` since this was last called for them, and back
 * to 0. For a screen that must say what a run of the producers added: a restore runs the restored
 * rules at once, and the entries they come due for must not appear unannounced (W7, iOS pass).
 * Counted across passes, since `reconcile` may fold a call into a pass already running, and kept
 * per user, since a pass already running when the import committed may make the restored user's
 * rows before the restore asks (A-05, W8 Android). A restore mints a new user, so another user's
 * rows (the data it replaced) are never told for it.
 */
export const takeRowsMadeByRules = (userId: string): number => {
  const made = madeByRules.get(userId) ?? 0;
  madeByRules.delete(userId);
  return made;
};

/** Registers the two producers, once per JS runtime. `text` words a reminder (the app has the language). */
export const startRecurringProducers = (text: ReminderText): void => {
  if (started) {
    return;
  }
  started = true;
  registerProducer({
    key: 'recurringMaterialiser',
    sync: async entitlement => {
      const userId = await userIdNow();
      if (!isPro(entitlement.state) || userId === null) {
        setRecurringState({behind: [], asks: []});
        return;
      }
      making = true;
      const {behind, asks, written} = await materialiseDue(userId, todayIsoDay()).finally(() => {
        making = false;
      });
      if (written > 0) {
        madeByRules.set(userId, (madeByRules.get(userId) ?? 0) + written);
      }
      setRecurringState({behind, asks});
    },
  });
  registerProducer({
    key: 'reminders',
    sync: async entitlement => {
      const userId = await userIdNow();
      if (!isPro(entitlement.state) || userId === null) {
        await scheduleReminders([]);
        return;
      }
      const upcoming = await getUpcoming(userId, todayIsoDay(), REMINDER_HORIZON_DAYS, true);
      const endsAtMs = certainEndOf(entitlement);
      const planned = planReminders(upcoming, Date.now(), text);
      await scheduleReminders(endsAtMs === null ? planned : planned.filter(reminder => reminder.fireAtMs <= endsAtMs));
    },
  });
  let first = true;
  observeTables(['categories', 'recurring_rules']).subscribe(() => {
    // The first emission is the subscription itself, not a change.
    if (first) {
      first = false;
      return;
    }
    // Without Pro nothing is made or pending, and no write changes that. `reconcile` never rejects,
    // and folds the writes that land during a pass into one more pass.
    if (!making && isPro(getEntitlement().state)) {
      void rerunProducers();
    }
  });
};

/**
 * Runs every producer again now, with the entitlement as it stands: after the
 * user changes a rule, so what is made and reminded follows at once.
 */
export const rerunProducers = (): Promise<void> => reconcile(getEntitlement());
