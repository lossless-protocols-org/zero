import React from 'react';
import {ScrollView, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Amount} from '../../../../ui/atoms/Amount';
import {FigureLine, FigureNote, FigureRule} from '../../components/FigureLines';
import {AccountHeadingTitle} from '../../../../ui/molecules/AccountHeadingList';
import {isListed} from '../../../../ui/molecules/AccountSections';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {formatBalance, pricedSentence} from '../../../../ui/accountWords';
import {displayAccountName} from '../../../../i18n/displayNames';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {goBack} from '../../../../platform/navigationUtils';
import {isPricedType, sideOfType} from '../../../../domain/accounts';
import {fromMoneyUnits, toMoneyUnits} from '../../../../domain/money';
import {partsOf} from '../../../../domain/positions';
import {formatDate, shiftIsoDay} from '../../../../domain/dates';
import {useNetWorthDetail} from '../../hooks/useNetWorthDetail';
import {signedAmount} from '../../accountCopy';
import {gs} from '../../../../ui/globalStyles';

const sum = (units: readonly number[]): number => units.reduce((total, n) => total + n, 0);

/**
 * Net worth (board a-networth): today's figure, then Held and Owed (people
 * are owed-side accounts) with what you owe and what is owed to you, the
 * two parts of everything (thesis S5), the day each priced account was last
 * counted (S7); then why it changed this month (thesis Result 4: Money in,
 * Spent, Value change by account, Unexplained with gross, S4 and S6), and
 * the month's moves in one sentence: they change no line above (F1).
 */
export const NetWorthScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const {worth, since, failed, people, valueParts, entriesSince, monthStart} = useNetWorthDetail();
  const today = formatDate(undefined);
  const tone = (n: number) => (n < 0 ? colors.accentRed : n > 0 ? colors.accentGreen : colors.primaryText);

  if (!worth) {
    return (
      <PrimaryView colors={colors}>
        <View style={[gs.mb10, gs.mt20]}>
          <AppHeader onPress={goBack} colors={colors} text={t('accounts.netWorthTitle')} />
        </View>
        {failed ? (
          <PrimaryText size={13} color={colors.accentRed}>
            {t('accounts.loadFailed')}
          </PrimaryText>
        ) : null}
      </PrimaryView>
    );
  }

  const accountUnits = worth.accounts.map(a => ({side: sideOfType(a.type), units: toMoneyUnits(a.balance)}));
  const peopleUnits = people.map(p => toMoneyUnits(p.balance));
  const held = sum(accountUnits.filter(a => a.side === 'held').map(a => a.units));
  const owedSet = [...accountUnits.filter(a => a.side === 'owed').map(a => a.units), ...peopleUnits];
  const owed = sum(owedSet);
  const owedParts = partsOf(owedSet);
  const everything = partsOf([...accountUnits.map(a => a.units), ...peopleUnits]);
  const priced = pricedSentence(
    worth.accounts
      .filter(a => isPricedType(a.type) && isListed(a))
      .map(a => ({
        name: displayAccountName(a.name, t),
        anchorDate: a.anchorDate,
        entriesSince: entriesSince.get(a.accountId) ?? false,
      })),
    'long',
    t,
    day => formatDisplayDate(day, 'dayMonth'),
  );
  const from = formatDisplayDate(monthStart, 'dayMonth');
  const before = since ? fromMoneyUnits(toMoneyUnits(worth.total) - toMoneyUnits(since.netWorthChange)) : 0;
  const valueLine = valueParts
    .map(part => [displayAccountName(part.name, t), signedAmount(formatAmount, part.amount)].join(' '))
    .join(' · ');

  return (
    <PrimaryView colors={colors}>
      <View style={[gs.mb10, gs.mt20]}>
        <AppHeader onPress={goBack} colors={colors} text={t('accounts.netWorthTitle')} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={gs.pb20}>
        <View style={[gs.rounded12, gs.px14, gs.py12, {backgroundColor: colors.containerColor}]} testID="net-worth">
          <PrimaryText size={11} color={colors.secondaryText}>
            {t('accounts.netWorthToday', {date: formatDisplayDate(today, 'date')})}
          </PrimaryText>
          <Amount size={24} weight="bold" color={worth.total < 0 ? colors.accentRed : colors.primaryText}>
            {formatBalance(formatAmount, worth.total)}
          </Amount>
          <FigureRule colors={colors} />
          <FigureLine label={t('accounts.sideHeld')} figure={formatBalance(formatAmount, fromMoneyUnits(held))} />
          <FigureLine label={t('accounts.sideOwed')} figure={formatBalance(formatAmount, fromMoneyUnits(owed))} />
          <FigureNote
            colors={colors}
            text={t('accounts.owedParts', {
              owe: formatAmount(fromMoneyUnits(-owedParts.below)),
              owed: formatAmount(fromMoneyUnits(owedParts.above)),
            })}
          />
          <FigureRule colors={colors} />
          <FigureLine
            label={t('accounts.everythingAbove')}
            figure={formatBalance(formatAmount, fromMoneyUnits(everything.above))}
            color={colors.accentGreen}
          />
          <FigureLine
            label={t('accounts.everythingBelow')}
            figure={formatBalance(formatAmount, fromMoneyUnits(everything.below))}
            color={colors.accentRed}
          />
          {priced ? (
            <PrimaryText size={11} color={colors.secondaryText} style={gs.mt4}>
              {priced}
            </PrimaryText>
          ) : null}
        </View>

        {since ? (
          <>
            <AccountHeadingTitle label={t('accounts.whyChanged', {from, to: formatDisplayDate(today, 'dayMonth')})} />
            <View
              style={[gs.rounded12, gs.px14, gs.py12, {backgroundColor: colors.containerColor}]}
              testID="why-changed">
              <FigureLine
                label={t('accounts.onDay', {date: formatDisplayDate(shiftIsoDay(monthStart, -1), 'dayMonth')})}
                figure={formatBalance(formatAmount, before)}
              />
              <FigureLine
                label={t('accounts.incomeLine')}
                figure={signedAmount(formatAmount, since.received)}
                color={colors.accentGreen}
              />
              <FigureLine label={t('accounts.spentWord')} figure={signedAmount(formatAmount, -since.spent)} />
              <FigureLine label={t('accounts.valueChange')} figure={signedAmount(formatAmount, since.revaluations)} />
              {valueLine ? <FigureNote colors={colors} text={valueLine} /> : null}
              <FigureLine label={t('accounts.unexplained')} figure={signedAmount(formatAmount, since.adjustments)} />
              <FigureNote
                colors={colors}
                text={t('accounts.grossLine', {amount: formatAmount(since.grossAdjustments)})}
              />
              <FigureRule colors={colors} />
              <FigureLine
                label={t('accounts.changeWord')}
                figure={signedAmount(formatAmount, since.netWorthChange)}
                color={tone(since.netWorthChange)}
                bold
              />
              <FigureLine label={t('accounts.todayWord')} figure={formatBalance(formatAmount, worth.total)} bold />
            </View>
            <PrimaryText size={11} color={colors.secondaryText} style={[gs.mt10, gs.px3]}>
              {t('accounts.movesSentence', {count: since.moveCount, amount: formatAmount(since.moveTotal)})}
            </PrimaryText>
          </>
        ) : null}
      </ScrollView>
    </PrimaryView>
  );
};
