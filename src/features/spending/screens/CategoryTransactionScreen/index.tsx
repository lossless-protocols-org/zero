import {View} from 'react-native';
import React, {useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {useRoute} from '@react-navigation/native';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {goBack} from '../../../../platform/navigationUtils';
import {TransactionList} from '../../components/TransactionList';
import {useAccountNames} from '../../hooks/useAccountNames';
import {useCategoryTransaction, CategoryTransactionRouteProp} from './useCategoryTransaction';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Amount} from '../../../../ui/atoms/Amount';
import {Icon} from '../../../../ui/atoms/Icons';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {gs} from '../../../../ui/globalStyles';
import {hexToRgba} from '../../../../ui/colorUtils';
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
    categoryName,
    categoryColor,
    categoryIcon,
    monthLabel,
    yearMonth,
  } = useCategoryTransaction(route);
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  // The total of one category, as it is: refunds past its spending put it below zero (thesis §19 G16).
  const total = totalAmount < 0 ? `−${formatAmount(-totalAmount)}` : formatAmount(totalAmount);

  const listHeader = useMemo(
    () => (
      <View style={[gs.rounded12, gs.py12, gs.px14, gs.mb10, {backgroundColor: colors.secondaryAccent}]}>
        <View style={[gs.rowCenter, gs.gap10]}>
          <View style={[gs.size36, gs.roundedFull, gs.center, {backgroundColor: hexToRgba(categoryColor, 0.125)}]}>
            <Icon dynamicName={categoryIcon || 'shapes'} size={18} color={categoryColor} />
          </View>
          <View style={gs.flex1}>
            <PrimaryText size={11} color={colors.secondaryText}>
              {monthLabel}
            </PrimaryText>
            <Amount size={15} weight="semibold">
              {total}
            </Amount>
          </View>
          <View style={[gs.px10, gs.py3, gs.rounded8, {backgroundColor: hexToRgba(categoryColor, 0.125)}]}>
            <PrimaryText size={12} weight="semibold" variant="number" color={categoryColor}>
              {t('transaction.txnCount', {count: transactions.length})}
            </PrimaryText>
          </View>
        </View>
      </View>
    ),
    [colors, total, categoryColor, categoryIcon, monthLabel, transactions.length, t],
  );

  const listEmpty = useMemo(
    () => (
      <View style={[gs.center, gs.mt30p]}>
        <View style={[gs.size50, gs.roundedFull, gs.center, {backgroundColor: colors.secondaryAccent}]}>
          <Icon name="receipt" size={22} color={colors.secondaryText} />
        </View>
        <PrimaryText size={13} color={colors.secondaryText} style={gs.mt10}>
          {t('transaction.noTransactionsInCategory', {category: categoryName})}
        </PrimaryText>
      </View>
    ),
    [colors, categoryName, t],
  );

  return (
    <PrimaryView colors={colors}>
      <View style={[gs.mb20, gs.mt20]}>
        <AppHeader onPress={goBack} colors={colors} text={categoryName} />
      </View>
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
