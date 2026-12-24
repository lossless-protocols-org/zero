import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import {selectActiveCategories} from '../../../store/slices/categoryDataSlice';
import {getAccounts, type AccountSummary} from '../../../data/services/accountService';
import {getNetWorth, getPersonBalances} from '../../../data/services/netWorthService';
import {settlePerson, SettleRuleError, type SettleWay} from '../../../data/services/settleService';
import {createAmountSchema} from '../../../i18n/validationSchema';
import {SETTLEMENT_DESCRIPTION} from '../../../i18n/displayNames';
import {getISODateTime, todayIsoDay} from '../../../domain/dates';
import {fromMoneyUnits, toMoneyUnits} from '../../../domain/money';
import {sideOfType, type AccountSide} from '../../../domain/accounts';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import {useProFeature} from '../../../ui/hooks/useProFeature';
import {useIncomeCategories} from '../../../ui/hooks/useIncomeCategories';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {accountPickerGroups} from '../../../ui/accountPickerGroups';

/** The account the money went through, with today's balance (Pro). */
export interface SettleAccount {
  id: string;
  name: string;
  side: AccountSide;
  balance: number;
}

/** Who is settled: a person (a `debtors` row; board a-settle is drawn for a person only). */
export type SettleTarget = {debtorId: string};

/** The one settled, as the form shows them: above zero they owe you, below zero you owe them. */
export interface SettleParty {
  name: string;
  balance: number;
  icon: string;
  color: string;
}

/**
 * Settle up with a person (board a-settle; design §19 G3). They owe you:
 * "Paid me back" (a move into the chosen account) or "I let it go" (Spent
 * under a chosen category). You owe them: "I paid them" (a move from the
 * chosen account) or "They let it go" (Money in under a chosen category).
 * The amount starts at all that stands and may be less. Without Pro there
 * is no account to choose: the default account takes it, as every free
 * lend and borrow (§19 G2 reading (a)). One write (settleService). A card
 * or a loan is not settled here: it is paid with a Move (boards a-card,
 * a-paybill), and a person is never an account (audit 2026-11-29).
 */
export const useSettleForm = ({debtorId}: SettleTarget) => {
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const formatAmount = useFormatAmount();
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
  const expenseCategories = useAppSelector(selectActiveCategories);
  const {listed: incomeCategories} = useIncomeCategories();
  const pro = useProFeature('accounts');
  const [person, setPerson] = useState<SettleParty | null>(null);
  const [missing, setMissing] = useState(false);
  const [accounts, setAccounts] = useState<readonly AccountSummary[]>([]);
  const [balances, setBalances] = useState<ReadonlyMap<string, SettleAccount>>(new Map());
  const [accountId, setAccountId] = useState<string | null>(null);
  const [way, setWayState] = useState<SettleWay>('paidBack');
  const [amount, setAmount] = useState('');
  const [pickerDate, setPickerDate] = useState(getISODateTime());
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) {
      return;
    }
    let live = true;
    const today = todayIsoDay();
    Promise.all([
      getPersonBalances(userId, today),
      pro ? getAccounts(userId) : Promise.resolve([]),
      pro ? getNetWorth(userId, today) : Promise.resolve(null),
    ])
      .then(([people, found, worth]) => {
        if (!live) {
          return;
        }
        const me: SettleParty | null = people.find(p => p.debtorId === debtorId) ?? null;
        setMissing(me === null);
        setPerson(me);
        if (me) {
          setAmount(String(Math.abs(me.balance)));
        }
        // A2 (F163): settled money lands in cash or a bank; a card or a loan is paid with a Move.
        const active = found.filter(account => account.active && sideOfType(account.type) === 'held');
        setAccounts(active);
        setBalances(
          new Map(
            (worth?.accounts ?? []).map(a => [
              a.accountId,
              {id: a.accountId, name: a.name, side: sideOfType(a.type), balance: a.balance},
            ]),
          ),
        );
        setAccountId((active.find(account => account.isDefault) ?? active[0])?.id ?? null);
      })
      .catch((error: unknown) => {
        appendErrorLog(error, false);
        if (live) {
          setMissing(true);
        }
      });
    return () => {
      live = false;
    };
  }, [userId, debtorId, pro]);

  const theyOwe = (person?.balance ?? 0) > 0;
  const stands = Math.abs(person?.balance ?? 0);
  const categories = theyOwe ? expenseCategories : incomeCategories;
  // SE1: none until the user picks one (it used to be the first, booked without a word).
  const category = categories.find(c => c.id === categoryId);

  // F130: the category belongs to a debt let go; changing the way drops it, so a later let go asks again.
  const setWay = useCallback(
    (next: SettleWay) => {
      if (next !== way) {
        setWayState(next);
        setCategoryId(null);
      }
    },
    [way],
  );

  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const value = Number(amount);
  const tooMuch = Number.isFinite(value) && toMoneyUnits(value) > toMoneyUnits(stands);
  const schemaIssues = amountSchema.issues(value).map(issue => issue.message);
  // B144: too much is said as it is typed, as Refund says it: Settle turns off at once, and on
  // Android a hidden keyboard leaves the field focused, so waiting for blur left it off with no
  // reason. The schema's own issues (empty, zero) still wait for the field to lose focus.
  const amountErrors = [
    ...(hasInteracted ? schemaIssues : []),
    ...(tooMuch ? [t('debtsTab.moreThanStands', {amount: formatAmount(stands)})] : []),
  ];
  const valid = person !== null && stands > 0 && schemaIssues.length === 0 && !tooMuch;

  /** The person's balance after this, as the thesis signs it: towards zero by the amount. */
  const personAfter = valid
    ? fromMoneyUnits(toMoneyUnits(person.balance) + (theyOwe ? -1 : 1) * toMoneyUnits(value))
    : null;
  const account = accountId ? balances.get(accountId) : undefined;
  /** The account's balance after a paid-back settle: money in when they paid you, out when you paid them. */
  const accountAfter =
    valid && account ? fromMoneyUnits(toMoneyUnits(account.balance) + (theyOwe ? 1 : -1) * toMoneyUnits(value)) : null;

  const pickAccount = useCallback(() => {
    void SheetManager.show('account-picker-sheet', {
      payload: {
        accounts: [...accounts],
        selectedId: accountId ?? undefined,
        onSelect: setAccountId,
        groups: accountPickerGroups(accounts, t),
        // Until this form's own read lands the sheet reads today's balances itself (CU3).
        balances: balances.size > 0 ? new Map([...balances].map(([id, row]) => [id, row.balance])) : undefined,
      },
    });
  }, [accounts, accountId, balances, t]);

  // M7 (audit 2026-11-29): `saving` is render state, so two taps in one frame both read it as
  // false and settle twice. The ref holds at once; released only on a failure (a saved form leaves).
  const savingRef = useRef(false);
  const save = useCallback(async () => {
    if (!valid || savingRef.current || !person) {
      setHasInteracted(true);
      return;
    }
    if (way === 'letGo' && !category) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const common = {
      amount: value,
      date: pickerDate,
      way,
      categoryId: category?.id,
      // Stored in English and translated where shown (M32).
      description: SETTLEMENT_DESCRIPTION,
      title: person.name,
    };
    try {
      await settlePerson(userId, {...common, debtorId, accountId: pro && way === 'paidBack' ? accountId : null});
    } catch (error) {
      if (!(error instanceof SettleRuleError)) {
        appendErrorLog(error, false);
      }
      savingRef.current = false;
      setSaving(false);
      await showAlert({type: 'error', message: t('debts.actionFailed')});
      return;
    }
    leaveSaved();
  }, [valid, person, way, category, userId, debtorId, value, pickerDate, pro, accountId, showAlert, t]);

  return {
    pro,
    person,
    missing,
    theyOwe,
    way,
    setWay,
    amount,
    setAmount,
    amountErrors,
    onAmountBlur: () => setHasInteracted(true),
    pickerDate,
    setPickerDate,
    account,
    accountName: accounts.find(a => a.id === accountId)?.name ?? '',
    pickAccount,
    categories,
    category,
    setCategoryId,
    value: valid ? value : null,
    personAfter,
    accountAfter,
    isValid: valid && (way === 'paidBack' || !!category),
    saving,
    save,
  };
};
