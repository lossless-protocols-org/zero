import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import {selectActiveCategories, selectIncomeCategories} from '../../../store/slices/categoryDataSlice';
import {canPayFrom} from '../../../domain/accounts';
import {getAccounts, type AccountSummary} from '../../../data/services/accountService';
import {quickWindowStart, rankQuickCategories} from '../../../data/services/categoryService';
import {getExpenseRowsSince} from '../../../data/services/expenseService';
import {
  RecurringRuleError,
  createRule,
  deleteRule,
  getRuleById,
  setRulePaused,
  updateRule,
  type RuleData,
  type RuleFields,
} from '../../../data/services/recurringService';
import {createAmountSchema, expenseDescriptionSchema} from '../../../i18n/validationSchema';
import {isCalendarDay, toDayKey, todayIsoDay} from '../../../domain/dates';
import {MAX_INTERVAL, type Cadence, type RuleTarget} from '../../../domain/recurrence';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
import {appendErrorLog} from '../../../platform/errorLog';
import {rerunProducers} from '../../../pro/producers';
import {reminderPermission, requestReminderPermission} from '../../../pro/reminders';
import {remindersAskedPreference} from '../../../platform/proNotices';
import {useDialog} from '../../../ui/context/DialogContext';
import {accountPickerGroups} from '../../../ui/accountPickerGroups';

/**
 * Add or edit a recurring rule (3.0, plan P9). An edit sends only what
 * changed (L6). After a save the producers run at once, so what is due is
 * made and reminders are set without waiting for the next open. The
 * Opened from an entry the rule made (`fromEntryId`), that entry and the
 * later ones change with the rule (REC-1). The
 * permission to show reminders is asked for here, the first time a rule with
 * a reminder is saved, and never on launch.
 */
export const useRuleForm = (ruleId?: string, fromEntryId?: string) => {
  const {t} = useTranslation();
  const {showAlert, showDialog} = useDialog();
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
  const expenseCategories = useAppSelector(selectActiveCategories);
  const incomeCategories = useAppSelector(selectIncomeCategories);
  const [loaded, setLoaded] = useState<RuleData | null>(null);
  /** The rule to edit is gone (deleted behind the open form): said as any missing record (B175). */
  const [missing, setMissing] = useState(false);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  /** The accounts (and an edited rule) are read: the form holds its opening values (F143). */
  const [ready, setReady] = useState(false);
  const [target, setTargetState] = useState<RuleTarget>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [varies, setVaries] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [cadence, setCadence] = useState<Cadence>('monthly');
  const [interval, setIntervalCount] = useState(1);
  const [startPicker, setStartPicker] = useState(`${todayIsoDay()}T09:00:00`);
  const [endDate, setEndDate] = useState<string | null>(null);
  const [remindDaysBefore, setRemindDaysBefore] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  // C9 (manual-2026-12 F42): reminders off for zero in the phone's settings, said on the Reminder
  // field on every visit, not once per install. Refused, or asked before and still not allowed
  // (Android cannot tell "no" from "never asked"); never asked is not off.
  const [remindersOff, setRemindersOff] = useState(false);
  const readRemindersOff = useCallback(async () => {
    const permission = await reminderPermission();
    setRemindersOff(permission === 'denied' || (permission !== 'granted' && remindersAskedPreference.get()));
  }, []);
  useEffect(() => {
    readRemindersOff().catch((error: unknown) => appendErrorLog(error, false));
  }, [readRemindersOff]);

  useEffect(() => {
    if (!userId) {
      return;
    }
    let live = true;
    Promise.all([getAccounts(userId), ruleId ? getRuleById(ruleId) : Promise.resolve(null)])
      .then(([found, rule]) => {
        if (!live) {
          return;
        }
        setAccounts(found);
        setReady(true);
        setMissing(Boolean(ruleId) && rule === null);
        if (rule) {
          setLoaded(rule);
          setTargetState(rule.target);
          setTitle(rule.title);
          setAmount(rule.amount === null ? '' : String(rule.amount));
          setVaries(rule.amount === null);
          setCategoryId(rule.categoryId);
          setAccountId(rule.accountId);
          setToAccountId(rule.toAccountId);
          setCadence(rule.cadence);
          setIntervalCount(rule.interval);
          setStartPicker(`${rule.startDate}T09:00:00`);
          setEndDate(rule.endDate);
          setRemindDaysBefore(rule.remindDaysBefore);
          return;
        }
        // A new rule starts on the default account (and, for a transfer, to the next one).
        const active = found.filter(account => account.active);
        const start = active.find(account => account.isDefault)?.id ?? active[0]?.id ?? '';
        setAccountId(start);
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, ruleId]);

  // CU8: an expense rule offers its categories most used first, as Add spent does (the last 90 days of
  // spending); an income rule its income categories in the user's order. Each kind only its own.
  const [usedCategoryIds, setUsedCategoryIds] = useState<readonly string[]>([]);
  useEffect(() => {
    if (!userId) {
      return;
    }
    let live = true;
    getExpenseRowsSince(userId, quickWindowStart(new Date()))
      .then(rows => {
        if (live) {
          setUsedCategoryIds(rows.map(row => row.categoryId));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId]);
  const categories = useMemo(
    () =>
      target === 'income'
        ? incomeCategories.filter(category => category.categoryStatus)
        : target === 'expense'
          ? rankQuickCategories(expenseCategories, usedCategoryIds)
          : [],
    [target, incomeCategories, expenseCategories, usedCategoryIds],
  );
  const active = useMemo(() => accounts.filter(account => account.active), [accounts]);

  const setTarget = useCallback(
    (next: RuleTarget) => {
      setTargetState(next);
      // The category belongs to a kind; a transfer has none and needs a second account.
      setCategoryId('');
      if (next === 'transfer') {
        setToAccountId(active.find(account => account.id !== accountId)?.id ?? null);
      } else {
        setToAccountId(null);
      }
      // B112: a move may leave savings, an expense may not. Spent takes over only an account the
      // picker would offer for it; otherwise the default (or the first) that can pay, or none.
      if (next === 'expense' && !active.some(account => account.id === accountId && canPayFrom(account.type))) {
        const paying = active.filter(account => canPayFrom(account.type));
        setAccountId((paying.find(account => account.isDefault) ?? paying[0])?.id ?? '');
      }
    },
    [active, accountId],
  );

  const pickAccount = useCallback(
    (which: 'from' | 'to') => {
      // A repeating expense is paid from money to spend or a card, as any expense; a transfer may name any.
      const offered = target === 'expense' ? active.filter(account => canPayFrom(account.type)) : active;
      void SheetManager.show('account-picker-sheet', {
        payload: {
          accounts: offered,
          selectedId: which === 'from' ? accountId : (toAccountId ?? undefined),
          onSelect: id => (which === 'from' ? setAccountId(id) : setToAccountId(id)),
          groups: accountPickerGroups(offered, t),
        },
      });
    },
    [active, accountId, toAccountId, target, t],
  );

  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const amountValue = Number(amount);
  const amountOk = varies || amountSchema.issues(amountValue).length === 0;
  const startDate = toDayKey(startPicker);
  const titleOk = expenseDescriptionSchema.isValid(title) && (target !== 'expense' || title.trim().length > 0);
  // B21: an amount typed but not allowed says so under its field, as Add spent's does.
  const amountError = varies || amount.trim() === '' ? undefined : amountSchema.issues(amountValue)[0]?.message;
  const endOk = endDate === null || endDate >= startDate;
  // B169: a rule whose category or account was archived opens with that id still set. It is not a
  // choice the form offers, so no chip is chosen and Save stays off, with the reason, until one is.
  const categoryOk = target === 'transfer' || categories.some(category => category.id === categoryId);
  const isActive = (id: string | null): boolean => active.some(account => account.id === id);
  const accountsOk = isActive(accountId) && (target !== 'transfer' || isActive(toAccountId));
  const isValid =
    (!ruleId || loaded !== null) &&
    titleOk &&
    amountOk &&
    (target === 'transfer' ? toAccountId !== accountId : categoryOk) &&
    accountsOk &&
    isCalendarDay(startDate) &&
    endOk &&
    interval >= 1 &&
    interval <= MAX_INTERVAL;

  /**
   * B21 (manual-2026-12 F142): Save is never off with nothing said. The first thing still
   * missing or wrong, in the form's order, shown over the Save button; null while Save is on.
   */
  const whyOff: string | null = isValid
    ? null
    : target === 'expense' && title.trim().length === 0
      ? t('recurring.needName')
      : !expenseDescriptionSchema.isValid(title)
        ? // I-456 (F83, C24): in the words of the field on screen, "Name", as its own error says.
          (expenseDescriptionSchema.issues(title, t('recurring.titleLabel'))[0]?.message ?? null)
        : !varies && amount.trim() === ''
          ? t('recurring.needAmount')
          : (amountError ??
            (!categoryOk
              ? t('transaction.pickCategory')
              : !accountsOk
                ? t('recurring.statusNeedsAccount')
                : target === 'transfer' && toAccountId === accountId
                  ? t('accounts.sameAccount')
                  : !endOk
                    ? t('recurring.endBeforeStart')
                    : null));

  const fields = (): RuleFields => ({
    target,
    title: title.trim(),
    categoryId: target === 'transfer' ? '' : categoryId,
    accountId,
    toAccountId: target === 'transfer' ? toAccountId : null,
    amount: varies ? null : amountValue,
    cadence,
    interval,
    startDate,
    endDate,
    remindDaysBefore,
  });

  /**
   * The first rule saved with a reminder asks, once per install; a refusal is
   * explained then. Later saves do not ask or explain again.
   */
  const askForReminders = async (): Promise<void> => {
    if (remindersAskedPreference.get() || (await reminderPermission()) === 'granted') {
      return;
    }
    remindersAskedPreference.set(true);
    if ((await requestReminderPermission()) !== 'granted') {
      await showAlert({type: 'info', message: t('recurring.permissionOff')});
    }
    await readRemindersOff();
  };

  /** What the form holds that the stored rule does not: an edit sends only this (L6). */
  const patchOf = (next: RuleFields, stored: RuleData): Partial<RuleFields> => {
    const patch: Partial<RuleFields> = {};
    // Object.keys of a RuleFields: its own keys.
    for (const key of Object.keys(next) as Array<keyof RuleFields>) {
      if (next[key] !== stored[key]) {
        // The same key on both sides of a RuleFields: the value has that key's type.
        (patch as Record<string, unknown>)[key] = next[key];
      }
    }
    return patch;
  };

  // B116, B167: `saving` is render state, so two taps in one frame both read it as false (two
  // rules, two pauses, two leaves). The ref holds at once, for Save, Pause and Delete alike;
  // released only when the form stays (a failure, or "no" to a question): a saved form leaves.
  const busyRef = useRef(false);

  const save = async (): Promise<void> => {
    if (!isValid || busyRef.current) {
      return;
    }
    busyRef.current = true;
    setSaving(true);
    try {
      const next = fields();
      if (ruleId && loaded) {
        await updateRule(ruleId, patchOf(next, loaded), todayIsoDay(), {fromEntryId});
      } else {
        // B4 (manual-2026-12 F144): one behaviour with the add form's Repeat (saveRepeating): a
        // back-dated First on starts there, and the days up to today are written with the rule.
        if (!isCalendarDay(next.startDate)) {
          throw new Error(`rule form: not a day: ${next.startDate}`); // isValid already refused it
        }
        await createRule(userId, next, next.startDate, {makeDueThrough: todayIsoDay()});
      }
      await rerunProducers();
      if (next.remindDaysBefore !== null) {
        await askForReminders();
      }
    } catch (error) {
      if (!(error instanceof RecurringRuleError)) {
        appendErrorLog(error, false);
      }
      busyRef.current = false;
      setSaving(false);
      await showAlert({type: 'error', message: t('recurring.saveFailed')});
      return;
    }
    setSaving(false);
    leaveSaved();
  };

  // B168: Pause and Resume only where they change something: a rule that has ended, or that waits
  // for a category or an account, neither runs nor resumes by them.
  const canPause = loaded !== null && (loaded.status === 'active' || loaded.status === 'paused');

  const togglePaused = async (): Promise<void> => {
    if (!loaded || !canPause || busyRef.current) {
      return;
    }
    busyRef.current = true;
    // B117: Pause leaves the form, so what was typed and not saved is asked about first, in the
    // words Back uses (useDiscardGuard).
    if (
      Object.keys(patchOf(fields(), loaded)).length > 0 &&
      !(await showDialog({
        type: 'warning',
        tone: 'danger',
        message: t('dialog.discardChanges'),
        okLabel: t('dialog.discard'),
        cancelLabel: t('dialog.keepEditing'),
      }))
    ) {
      busyRef.current = false;
      return;
    }
    try {
      await setRulePaused(loaded.id, loaded.status !== 'paused');
      await rerunProducers();
    } catch (error) {
      appendErrorLog(error, false);
      busyRef.current = false;
      await showAlert({type: 'error', message: t('recurring.saveFailed')});
      return;
    }
    leaveSaved();
  };

  const remove = async (): Promise<void> => {
    if (!loaded || busyRef.current) {
      return;
    }
    busyRef.current = true;
    if (
      !(await showDialog({
        type: 'warning',
        tone: 'danger',
        message: t('recurring.deleteConfirm'),
        okLabel: t('recurring.deleteOk'),
      }))
    ) {
      busyRef.current = false;
      return;
    }
    try {
      await deleteRule(loaded.id);
      await rerunProducers();
    } catch (error) {
      appendErrorLog(error, false);
      busyRef.current = false;
      await showAlert({type: 'error', message: t('recurring.saveFailed')});
      return;
    }
    leaveSaved();
  };

  return {
    isEditing: Boolean(ruleId),
    loaded,
    missing,
    ready,
    target,
    setTarget,
    title,
    setTitle,
    amount,
    setAmount,
    varies,
    setVaries,
    categories,
    categoryId,
    setCategoryId,
    from: accounts.find(account => account.id === accountId),
    to: accounts.find(account => account.id === toAccountId),
    pickAccount,
    cadence,
    setCadence,
    interval,
    setIntervalCount,
    startPicker,
    setStartPicker,
    endDate,
    setEndDate,
    remindDaysBefore,
    setRemindDaysBefore,
    /** Reminders are off for zero in the phone's settings (C9): said on the Reminder field. */
    remindersOff,
    amountError,
    whyOff,
    isValid,
    saving,
    save,
    canPause,
    togglePaused,
    remove,
  };
};
