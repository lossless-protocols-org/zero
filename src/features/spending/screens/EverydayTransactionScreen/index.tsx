import {View} from 'react-native';
import React, {useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {useRoute} from '@react-navigation/native';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {SummaryFigure} from '../../../../ui/molecules/SummaryFigure';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {goBack} from '../../../../platform/navigationUtils';
import {TransactionList} from '../../components/TransactionList';
import {useAccountNames} from '../../hooks/useAccountNames';
import {useEverydayTransaction, EverydayTransactionRouteProp} from './useEverydayTransaction';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Icon} from '../../../../ui/atoms/Icons';
import {useFormatSpend} from '../../../../ui/hooks/useFormatSpend';
import {gs} from '../../../../ui/globalStyles';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {usePeriodArticulation} from '../../../../ui/hooks/usePeriodArticulation';

export const EverydayTransactionScreen = () => {
  const route = useRoute<EverydayTransactionRouteProp>();
  // Pro: each row says its account after its category (canvas 2026-11-21).
  const accountNames = useAccountNames();
  const {
    refunds,
    refundedByExpense,
    formattedDate,
    colors,
    expenseDate,
    allEverydayTransactions,
    totalAmountForTheDay,
  } = useEverydayTransaction(route);
  const {t} = useTranslation();
  // Net of refunds; a refund-only day or category reads as money back.
  const formatSpend = useFormatSpend();
  // Pro: the moves dated this day (transfers, lends and borrows). They are not spending, so not listed here.
  const moves = usePeriodArticulation(expenseDate, expenseDate)?.moveCount ?? 0;

  // P4-H15: the day's figure under "Spent", no companion and no card (P4-C5). The date is the bar's title.
  // A day whose refunds outweigh its spending reads as money back, in green, as on Home (F53).
  const listHeader = useMemo(() => {
    const spend = formatSpend(totalAmountForTheDay);
    return (
      <SummaryFigure
        label={t('reports.spent')}
        figure={spend.text}
        figureColor={spend.isBack ? colors.positive : undefined}
        testID="day-summary"
      />
    );
  }, [colors.positive, formatSpend, totalAmountForTheDay, t]);

  const listEmpty = useMemo(
    () => (
      <View style={[gs.center, gs.mt30p]}>
        <View style={[gs.size50, gs.roundedFull, gs.center, {backgroundColor: colors.secondaryAccent}]}>
          <Icon name="notebook" size={22} color={colors.secondaryText} />
        </View>
        <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt10}>
          {/* The day as the title writes it, in the locale's style (F59). */}
          {t('transaction.noTransactionsOnDate', {date: formattedDate})}
        </PrimaryText>
      </View>
    ),
    [colors, formattedDate, t],
  );

  // Pro: the moves of the day are not listed, said while it teaches, then behind an (i) (B5 §6).
  const listFooter = useMemo(
    () =>
      moves > 0 ? (
        <View style={gs.mt6}>
          <HintDisclosure id="reports.dayMovesNotListed" text={t('reports.dayMovesNotListed', {count: moves})} />
        </View>
      ) : undefined,
    [moves, t],
  );

  return (
    <PrimaryView colors={colors}>
      <AppBar variant="pushed" title={formattedDate} onBack={goBack} />
      <DataErrorBanner domains={['expense']} />
      <TransactionList
        allExpenses={allEverydayTransactions}
        refunds={refunds}
        refundedByExpense={refundedByExpense}
        accountNames={accountNames}
        targetDate={expenseDate}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={listFooter}
        withoutDayHeaders
      />
    </PrimaryView>
  );
};
