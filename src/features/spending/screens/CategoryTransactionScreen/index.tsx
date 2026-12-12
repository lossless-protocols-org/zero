import {View} from 'react-native';
import React, {useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {useRoute} from '@react-navigation/native';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {SummaryFigure} from '../../../../ui/molecules/SummaryFigure';
import {goBack} from '../../../../platform/navigationUtils';
import {TransactionList} from '../../components/TransactionList';
import {useAccountNames} from '../../hooks/useAccountNames';
import {useCategoryTransaction, CategoryTransactionRouteProp} from './useCategoryTransaction';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Icon} from '../../../../ui/atoms/Icons';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {gs} from '../../../../ui/globalStyles';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';

export const CategoryTransactionScreen = () => {
  const route = useRoute<CategoryTransactionRouteProp>();
  // Pro: each row says its account after its category (canvas 2026-11-21).
  const accountNames = useAccountNames();
  const {
    refunds,
    refundedByExpense,
    colors,
    transactions,
    totalAmount,
    entryCount,
    categoryName,
    monthLabel,
    yearMonth,
  } = useCategoryTransaction(route);
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  // The total of one category, as it is: refunds past its spending put it below zero (thesis §19 G16).
  const total = totalAmount < 0 ? `−${formatAmount(-totalAmount)}` : formatAmount(totalAmount);

  // P4-H15, P4-H7: the period, the category's figure and how many entries it holds; no card (P4-C5).
  const entries = entryCount;
  const listHeader = useMemo(
    () => (
      <SummaryFigure
        label={monthLabel}
        figure={total}
        companion={t('transaction.entryCount', {count: entries})}
        testID="category-summary"
      />
    ),
    [total, monthLabel, entries, t],
  );

  const listEmpty = useMemo(
    () => (
      <View style={[gs.center, gs.mt30p]}>
        <View style={[gs.size50, gs.roundedFull, gs.center, {backgroundColor: colors.secondaryAccent}]}>
          <Icon name="notebook" size={22} color={colors.secondaryText} />
        </View>
        <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt10}>
          {t('transaction.noTransactionsInCategory', {category: categoryName})}
        </PrimaryText>
      </View>
    ),
    [colors, categoryName, t],
  );

  return (
    <PrimaryView colors={colors}>
      <AppBar variant="pushed" title={categoryName} onBack={goBack} />
      <DataErrorBanner domains={['expense']} />
      <TransactionList
        allExpenses={transactions}
        refunds={refunds}
        refundedByExpense={refundedByExpense}
        accountNames={accountNames}
        targetMonth={yearMonth}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
      />
    </PrimaryView>
  );
};
