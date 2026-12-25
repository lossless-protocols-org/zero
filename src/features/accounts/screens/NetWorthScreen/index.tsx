import React from 'react';
import {ScrollView, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {EmptyState} from '../../../../ui/atoms/EmptyState';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {SummaryFigure} from '../../../../ui/molecules/SummaryFigure';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {FigureLine, FigureNote, FigureRule} from '../../../../ui/molecules/FigureLines';
import {AccountHeadingTitle} from '../../../../ui/molecules/AccountHeadingList';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {formatBalance, pricedSentence, signedAmount, toneOf} from '../../../../ui/accountWords';
import {displayAccountName} from '../../../../i18n/displayNames';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {goBack, navigate} from '../../../../platform/navigationUtils';
import {isListed, isPricedType, sideOfType} from '../../../../domain/accounts';
import {fromMoneyUnits, toMoneyUnits} from '../../../../domain/money';
import {heldAndOwedOf, type Parts} from '../../../../domain/positions';
import {formatDate, shiftIsoDay} from '../../../../domain/dates';
import {useNetWorthDetail} from '../../hooks/useNetWorthDetail';
import {useLastChecks} from '../../../../ui/hooks/useLastChecks';
import {useShownParts} from '../../../../ui/hooks/useShownParts';
import {gs} from '../../../../ui/globalStyles';

/**
 * Net worth (board a-networth; design audit 2026-12 P5-N1, D19, P4-C5):
 * today's figure as the one SummaryFigure, the two parts of everything
 * (thesis S5) as its companion; then the subtraction Held − Owed = Net worth
 * (people are owed-side accounts; Owed sign-turned, positive when you owe,
 * ruling D-B), Held with its parts (NEW-2) and Owed with what you owe and
 * what is owed to you; the day each priced account was last counted (S7);
 * then why it changed this month (thesis Result 4: Money in, Spent, Value
 * change by account, Unexplained with gross, S4 and S6), and the month's
 * moves in one short line, when there were any (N3): they change no line above (F1).
 */
export const NetWorthScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const shown = useShownParts();
  const {worth, since, failed, peopleUnits, valueParts, entriesSince, monthStart} = useNetWorthDetail();
  const today = formatDate(undefined);
  // Ruling A7: the day each account was last checked, an opening balance not counted, as on Money.
  const lastCheckOf = useLastChecks(worth?.accounts);

  if (!worth) {
    return (
      <PrimaryView colors={colors}>
        <AppBar variant="pushed" title={t('accounts.netWorthTitle')} onBack={goBack} />
        {failed ? (
          <PrimaryText token="meta" color={colors.error}>
            {t('accounts.loadFailed')}
          </PrimaryText>
        ) : null}
      </PrimaryView>
    );
  }

  // P5-N2: no listed account and no person: nothing to add up. The default Cash counts, at zero too,
  // as Money lists it beside its own Net worth (device pass 2026-12-05).
  const nothingToAdd = worth.accounts.every(a => !isListed(a));
  if (nothingToAdd && peopleUnits.length === 0) {
    return (
      <PrimaryView colors={colors}>
        <AppBar variant="pushed" title={t('accounts.netWorthTitle')} onBack={goBack} />
        <EmptyState
          colors={colors}
          type="Accounts"
          message={t('accounts.netWorthEmpty')}
          action={{label: t('accounts.add'), onPress: () => navigate('AccountFormScreen', {side: 'held'})}}
        />
      </PrimaryView>
    );
  }

  const sides = heldAndOwedOf(
    worth.accounts.map(a => ({side: sideOfType(a.type), units: toMoneyUnits(a.balance)})),
    peopleUnits,
  );
  // D-B: below zero, people owe you more than you owe: the word and the caption turn, as on Debts.
  const owedToYou = sides.owed < 0;
  // FMT-005: the parts as shown, adding up to the figure above them; a part that rounds to nothing is none.
  const partsText = (exact: Parts) => {
    const parts = shown(exact);
    return parts.below === 0
      ? t('accounts.nothingBelowZero')
      : parts.above === 0
        ? t('accounts.nothingAboveZero')
        : t('accounts.partsLine', {
            above: formatAmount(fromMoneyUnits(parts.above)),
            below: formatBalance(formatAmount, fromMoneyUnits(parts.below)),
          });
  };
  const pricedAccounts = worth.accounts.filter(a => isPricedType(a.type) && isListed(a));
  // Said once every priced account's last check is read, so it never says one word and then another.
  const priced = pricedAccounts.some(a => lastCheckOf(a) === undefined)
    ? ''
    : pricedSentence(
        pricedAccounts.map(a => ({
          name: displayAccountName(a.name, t),
          anchorDate: lastCheckOf(a) ?? null,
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

  const everythingParts = partsText(sides.everything);
  const heldParts = partsText(sides.heldParts);

  return (
    <PrimaryView colors={colors}>
      <AppBar variant="pushed" title={t('accounts.netWorthTitle')} onBack={goBack} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={gs.pb20}>
        <View testID="net-worth">
          <SummaryFigure
            label={t('accounts.netWorthToday', {date: formatDisplayDate(today, 'date')})}
            figure={formatBalance(formatAmount, worth.total)}
            figureColor={toneOf(worth.total, colors)}
            companion={everythingParts}
          />
          {/* P5-N1: one subtraction, Held − Owed = Net worth (D-B); cards group rows only (P4-C5). */}
          <View style={[gs.rounded12, gs.px14, gs.py12, {backgroundColor: colors.containerColor}]}>
            <FigureLine
              label={t('accounts.sideHeld')}
              figure={formatBalance(formatAmount, fromMoneyUnits(sides.held))}
            />
            {/* NEW-2 (thesis S5): Held is a sum of balances, so its two parts sit under it; left out when
                they say what the head already said (NW-010: "Nothing here is below zero." twice). */}
            {heldParts === everythingParts ? null : <FigureNote colors={colors} text={heldParts} />}
            {/* D-J, D-B: the word follows the sign as on Debts and the figure is positive; the caption turns with it.
                B159 (N-04): at exactly zero no direction is said, as Money says it. */}
            <FigureLine
              label={
                sides.owed === 0
                  ? t('accounts.nothingOwedNet')
                  : owedToYou
                    ? t('accounts.owedToYouNet')
                    : t('accounts.youOweNet')
              }
              figure={formatBalance(formatAmount, fromMoneyUnits(Math.abs(sides.owed)))}
            />
            <FigureNote
              colors={colors}
              text={t('accounts.owedParts', {
                owe: formatAmount(fromMoneyUnits(-sides.owedParts.below)),
                owed: formatAmount(fromMoneyUnits(sides.owedParts.above)),
              })}
            />
            <FigureRule colors={colors} />
            <FigureLine
              label={t('accounts.netWorthTitle')}
              figure={formatBalance(formatAmount, worth.total)}
              color={toneOf(worth.total, colors)}
              bold
            />
            <FigureNote
              colors={colors}
              text={owedToYou ? t('accounts.heldPlusOwedToYou') : t('accounts.heldMinusOwed')}
            />
          </View>
          {priced ? (
            <PrimaryText token="meta" color={colors.secondaryText} style={[gs.mt10, gs.px3]}>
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
                color={toneOf(since.received, colors)}
              />
              <FigureLine label={t('accounts.spentWord')} figure={signedAmount(formatAmount, -since.spent)} />
              <FigureLine label={t('accounts.valueChange')} figure={signedAmount(formatAmount, since.revaluations)} />
              {valueLine ? <FigureNote colors={colors} text={valueLine} /> : null}
              {/* P5-L1 (D-J): a check gap shows once a check found one; a zero term leaves the sum as it is. */}
              {since.adjustments !== 0 || since.grossAdjustments !== 0 ? (
                <>
                  <FigureLine
                    label={t('accounts.unexplained')}
                    figure={signedAmount(formatAmount, since.adjustments)}
                  />
                  <FigureNote
                    colors={colors}
                    text={t('accounts.grossLine', {amount: formatAmount(since.grossAdjustments)})}
                  />
                </>
              ) : null}
              <FigureRule colors={colors} />
              <FigureLine
                label={t('accounts.changeWord')}
                figure={signedAmount(formatAmount, since.netWorthChange)}
                color={toneOf(since.netWorthChange, colors)}
                bold
              />
              <FigureLine label={t('accounts.todayWord')} figure={formatBalance(formatAmount, worth.total)} bold />
            </View>
            {/* N3: the moves only when there were some (a hint only in its state). */}
            {since.moveCount > 0 ? (
              <View style={[gs.mt10, gs.px3]}>
                <PrimaryText token="meta" color={colors.secondaryText}>
                  {t('accounts.movesShort', {count: since.moveCount, amount: formatAmount(since.moveTotal)})}
                </PrimaryText>
                <HintDisclosure
                  id="net-worth-moves"
                  text={t('accounts.movesSentence', {count: since.moveCount, amount: formatAmount(since.moveTotal)})}
                />
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </PrimaryView>
  );
};
