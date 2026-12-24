import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {ItemContext} from '../../../../ui/molecules/ItemContext';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {AmountInput} from '../../../../ui/atoms/AmountInput';
import {RecordGate} from '../../../../ui/molecules/RecordGate';
import {useRecord} from '../../../../ui/hooks/useRecord';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useDialog} from '../../../../ui/context/DialogContext';
import {useAppSelector} from '../../../../store/hooks';
import {selectCurrencyCode} from '../../../../store/slices/currencyDataSlice';
import {selectUserId} from '../../../../store/slices/userIdSlice';
import {selectCategoryData, selectIncomeCategories} from '../../../../store/slices/categoryDataSlice';
import {getAccounts} from '../../../../data/services/accountService';
import {displayAccountName, displayCategoryName} from '../../../../i18n/displayNames';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {createAmountSchema} from '../../../../i18n/validationSchema';
import {confirmOccurrence, getRuleById, type RuleData} from '../../../../data/services/recurringService';
import {occurrence} from '../../../../domain/recurrence';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {goBack} from '../../../../platform/navigationUtils';
import {appendErrorLog, logRejection} from '../../../../platform/errorLog';
import {rerunProducers} from '../../../../pro/producers';
import {moveWords} from '../../../../ui/hooks/useComingUp';
import {sideOfType} from '../../../../domain/accounts';
import type {HomeStackParamList} from '../../../../navigation/types';
import {gs} from '../../../../ui/globalStyles';

const Confirm = ({rule, index}: {rule: RuleData; index: number}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const {showAlert} = useDialog();
  const currencyCode = useAppSelector(selectCurrencyCode);
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const schema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const issues = schema.issues(Number(amount));
  const valid = issues.length === 0;
  // B21: a typed amount that Add refuses says why under the field (none before anything is typed).
  const amountError = amount.trim() === '' ? undefined : issues[0]?.message;
  const date = formatDisplayDate(occurrence(rule, index), 'dayMonth');
  const formatAmount = useFormatAmount();
  const userId = useAppSelector(selectUserId);
  const expenseCategories = useAppSelector(selectCategoryData);
  const incomeCategories = useAppSelector(selectIncomeCategories);
  const category =
    expenseCategories.find(c => c.id === rule.categoryId) ?? incomeCategories.find(c => c.id === rule.categoryId);
  // CU10: the account the entry is made on (a move: both ends), named before the amount is typed.
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [owedIds, setOwedIds] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!userId) {
      return undefined;
    }
    let live = true;
    getAccounts(userId)
      .then(accounts => {
        if (live) {
          setNames(new Map(accounts.map(account => [account.id, displayAccountName(account.name, t)])));
          setOwedIds(
            new Set(accounts.filter(account => sideOfType(account.type) === 'owed').map(account => account.id)),
          );
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, t]);
  const from = names.get(rule.accountId) ?? '';
  const to = rule.toAccountId ? (names.get(rule.toAccountId) ?? '') : '';
  const fromLine = !from ? '' : to ? t('recurring.fromTo', {from, to}) : t('recurring.fromAccount', {account: from});
  // C30 (F121): a rule with no name (money in may have none) is called by its category; a move has
  // none, so by where it goes (B115), as its row on Coming up is.
  const title =
    rule.title ||
    (rule.target === 'transfer'
      ? moveWords(to, owedIds.has(rule.toAccountId ?? ''), t)
      : category
        ? displayCategoryName(category.name, t)
        : '');

  // B116: `saving` is render state, so two taps in one frame both read it as false, and the second
  // was refused as stale and reported as a failure. The ref holds at once; released only on a failure.
  const savingRef = useRef(false);
  const save = useCallback(async () => {
    if (!valid || savingRef.current) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await confirmOccurrence(rule.id, index, Number(amount));
      await rerunProducers();
    } catch (error) {
      appendErrorLog(error, false);
      savingRef.current = false;
      setSaving(false);
      await showAlert({type: 'error', message: t('recurring.saveFailed')});
      return;
    }
    goBack();
  }, [valid, rule.id, index, amount, showAlert, t]);

  return (
    <PrimaryView colors={colors}>
      <AppBar variant="form" title={t('recurring.confirmTitle')} leading="back" onLeading={goBack} />
      <FormScroll
        footer={
          <PrimaryButton
            onPress={() => logRejection(save())}
            colors={colors}
            // CU10: the verb and the amount ("Add ₹1,200"), as Add spent (D-G).
            buttonTitle={valid ? t('transaction.addAmount', {amount: formatAmount(Number(amount))}) : t('common.add')}
            disabled={!valid || saving}
          />
        }>
        {/* P4-H8: the rule, as the form's first row, in place of the bar's subtitle. */}
        <ItemContext
          title={title}
          status={fromLine || undefined}
          dynamicIcon={category?.icon || 'refresh-cw'}
          tint={category?.color || undefined}
        />
        <PrimaryText token="body" style={gs.mb10}>
          {t('recurring.confirmLead', {title, date})}
        </PrimaryText>
        <AmountInput
          value={amount}
          onChangeText={setAmount}
          returnKeyType="done"
          accessibilityLabel={t('recurring.amountLabel')}
          autoFocus
          error={amountError}
          style={gs.mb15}
        />
      </FormScroll>
    </PrimaryView>
  );
};

/** The amount for an occurrence of a rule that varies: entered, the entry is made on its day. */
export const ConfirmRecurringScreen = () => {
  const {ruleId, index} = useRoute<RouteProp<HomeStackParamList, 'ConfirmRecurringScreen'>>().params;
  const state = useRecord(ruleId, getRuleById);
  return <RecordGate state={state}>{rule => <Confirm rule={rule} index={index} />}</RecordGate>;
};
