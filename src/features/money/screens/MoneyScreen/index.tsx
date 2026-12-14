import {ScrollView, View} from 'react-native';
import React, {useCallback, useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {AddFab} from '../../../../ui/atoms/AddFab';
import {EmptyState} from '../../../../ui/atoms/EmptyState';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {SummaryFigure} from '../../../../ui/molecules/SummaryFigure';
import {HeldOwedBar} from '../../../../ui/molecules/HeldOwedBar';
import {Row} from '../../../../ui/molecules/Row';
import {AccountHeadingList, type AccountHeading} from '../../../../ui/molecules/AccountHeadingList';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFabScroll} from '../../../../ui/hooks/useFabScroll';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {useNetWorth} from '../../../../ui/hooks/useNetWorth';
import {usePeopleUnits} from '../../../../ui/hooks/usePeopleUnits';
import {usePricedReadings} from '../../../../ui/hooks/usePricedReadings';
import {useAccountRowActions} from '../../../../ui/hooks/useAccountRowActions';
import {formatBalance, headingOf, pricedSentence, toneOf} from '../../../../ui/accountWords';
import {displayAccountName} from '../../../../i18n/displayNames';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {navigate} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {accountKindKey, isListed, isPricedType, sideOfType} from '../../../../domain/accounts';
import {fromMoneyUnits, toMoneyUnits} from '../../../../domain/money';
import {heldAndOwedOf, partsOf} from '../../../../domain/positions';
import {useShownParts} from '../../../../ui/hooks/useShownParts';
import {formatDate} from '../../../../domain/dates';
import {groupByHeading} from '../../../../domain/headings';
import type {AccountBalance} from '../../../../data/services/netWorthService';
import {headingSubtotalOf} from '../../headingSubtotal';
import {useEditHeadings} from '../../hooks/useEditHeadings';
import {useLastChecks} from '../../../../ui/hooks/useLastChecks';
import {EditHeadingsLink} from '../../components/EditHeadingsLink';
import {gs} from '../../../../ui/globalStyles';

/** Thunk domains the Money tab loads from. */
const MONEY_DOMAINS = ['user'];

const unitsOf = (accounts: readonly AccountBalance[]): number[] => accounts.map(a => toMoneyUnits(a.balance));
const sumOf = (accounts: readonly AccountBalance[]): number =>
  fromMoneyUnits(unitsOf(accounts).reduce((sum, units) => sum + units, 0));

/**
 * The Money tab (Pro; board a-money): what is held, today. Held as the one
 * SummaryFigure (D19), its two parts (thesis S5) and the day each priced
 * account was last counted (S7) as its companion (P5-MO1); Held against
 * Owed on one bar, each half opening Net worth or Debts (P5-J2, D-H); the
 * way into Net worth as a row (P4-C5); then every held account under the owner's own
 * headings, each heading with its subtotal. Rows add up to their heading,
 * headings to Held. A closed account is listed while it still holds
 * something (isListed). Tap opens an account; swipe right edits it, left
 * deletes it (asks first). The plus adds a held account.
 */
export const MoneyScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const fabScroll = useFabScroll();
  const formatAmount = useFormatAmount();
  const {worth, failed} = useNetWorth(true);
  const peopleUnits = usePeopleUnits();
  const entriesSince = usePricedReadings(worth?.accounts);
  const actions = useAccountRowActions();
  const today = formatDate(undefined);
  const addAccount = useCallback(() => navigate('AccountFormScreen', {side: 'held'}), []);
  const dayMonth = useCallback((day: string) => formatDisplayDate(day, 'dayMonth'), []);
  const editHeadings = useEditHeadings(addAccount);

  const held = useMemo(() => (worth?.accounts ?? []).filter(a => sideOfType(a.type) === 'held'), [worth]);
  const listed = useMemo(() => held.filter(isListed), [held]);
  // A7: the day of the last check, as the account's own screen reads it; an opening balance is not one.
  const lastCheckOf = useLastChecks(listed);
  const total = sumOf(held);
  const shownOf = useShownParts();
  // FMT-005: the parts as shown, adding up to Held as shown; a part that rounds to nothing is none.
  const parts = shownOf(partsOf(unitsOf(held)));

  const partsLine =
    parts.below === 0
      ? t('accounts.nothingBelowZero')
      : parts.above === 0
        ? t('accounts.nothingAboveZero')
        : t('accounts.partsLine', {
            above: formatAmount(fromMoneyUnits(parts.above)),
            below: formatBalance(formatAmount, fromMoneyUnits(parts.below)),
          });
  const priced = listed.filter(a => isPricedType(a.type));
  // Said once every priced account's last check is read, so it never says one word and then another.
  const pricedLine = priced.some(a => lastCheckOf(a) === undefined)
    ? ''
    : pricedSentence(
        priced.map(a => ({
          name: displayAccountName(a.name, t),
          anchorDate: lastCheckOf(a) ?? null,
          entriesSince: entriesSince.get(a.accountId) ?? false,
        })),
        'short',
        t,
        dayMonth,
      );

  const subtitleOf = useCallback(
    (account: AccountBalance): string => {
      if (!account.active) {
        return t('accounts.closed');
      }
      const checked = lastCheckOf(account);
      if (checked === undefined) {
        return '';
      }
      if (checked === null) {
        return t('accounts.neverChecked');
      }
      const date = dayMonth(checked);
      if (!isPricedType(account.type)) {
        return t('accounts.checkedOn', {date});
      }
      return entriesSince.get(account.accountId)
        ? t('accounts.checkedEntriesSince', {date})
        : t('accounts.checkedNoEntriesSince', {date});
    },
    [t, dayMonth, entriesSince, lastCheckOf],
  );

  // One heading per word whatever its case ("Savings", "savings"), as on Debts and in the form: the first spelling shown (M4).
  const groups = useMemo(() => groupByHeading(listed, accountKindKey, account => headingOf(account, t)), [listed, t]);

  const headings = useMemo((): AccountHeading[] => {
    return groups.map(({key, label, items: accounts}) => {
      // NEW-5 (thesis S5): one figure, or both parts when the heading holds both signs, as on Debts.
      const subtotal = headingSubtotalOf('held', shownOf(partsOf(unitsOf(accounts))), t, formatAmount, colors);
      return {
        key,
        label,
        subtotal: subtotal.text,
        subtotalColor: subtotal.color,
        rows: accounts.map(account => {
          const name = displayAccountName(account.name, t);
          return {
            key: account.accountId,
            icon: account.icon,
            iconColor: account.color || undefined,
            title: name,
            subtitle: subtitleOf(account),
            amount: formatBalance(formatAmount, account.balance),
            amountColor: account.balance < 0 ? colors.owed : undefined,
            onPress: () => navigate('AccountScreen', {accountId: account.accountId}),
            onEdit: () => actions.edit(account),
            onDelete: () => logRejection(actions.remove(account)),
            editLabel: t('accounts.editTitle'),
            deleteLabel: t('common.delete'),
            testID: `account-${account.accountId}`,
          };
        }),
      };
    });
  }, [groups, t, formatAmount, colors, subtitleOf, actions, shownOf]);

  const heldFigure = formatBalance(formatAmount, total);
  const netWorth = worth ? formatBalance(formatAmount, worth.total) : '';
  // Net worth's own reading (D-B): Owed is positive when you owe, people on the owed side.
  const sides = heldAndOwedOf(
    (worth?.accounts ?? []).map(account => ({side: sideOfType(account.type), units: toMoneyUnits(account.balance)})),
    peopleUnits,
  );
  // D-B: below zero, people owe you more than you owe: the word turns (as on Debts), the figure is positive.
  const owedToYou = sides.owed < 0;
  // `shown` is the printed figure; `units` keeps its sign for the bar (below zero draws no half).
  const halfOf = (label: string, units: number, onPress: () => void, shown = units) => {
    const amount = formatBalance(formatAmount, fromMoneyUnits(shown));
    return {label, amount, units, onPress, spoken: t('common.fieldValue', {field: label, value: amount})};
  };

  return (
    <PrimaryView colors={colors} useBottomPadding={false} useSidePadding={false}>
      <View style={gs.px16}>
        <AppBar variant="tab" title={t('money.title')} />
        <DataErrorBanner domains={MONEY_DOMAINS} failed={failed} />
      </View>
      <ScrollView
        contentContainerStyle={[gs.px16, gs.pb100]}
        showsVerticalScrollIndicator={false}
        onScroll={fabScroll.onScroll}
        scrollEventThrottle={fabScroll.scrollEventThrottle}>
        {worth ? (
          <>
            <SummaryFigure
              testID="money-held"
              label={t('accounts.heldToday', {date: dayMonth(today)})}
              figure={heldFigure}
              figureColor={toneOf(total, colors)}
              companion={[partsLine, pricedLine].filter(Boolean).join(' ')}
            />
            <HeldOwedBar
              testID="held-owed-bar"
              held={halfOf(t('accounts.sideHeld'), sides.held, () => navigate('NetWorthScreen'))}
              owed={halfOf(
                // N-04: at exactly zero no direction is said.
                sides.owed === 0
                  ? t('accounts.nothingOwedNet')
                  : owedToYou
                    ? t('accounts.owedToYouNet')
                    : t('accounts.youOweNet'),
                sides.owed,
                () => navigate('TabStack', {screen: 'DebtsScreen'}),
                Math.abs(sides.owed),
              )}
            />
            <Row
              title={t('accounts.netWorthTitle')}
              amount={netWorth}
              amountColor={toneOf(worth.total, colors)}
              chevron
              container="card"
              onPress={() => navigate('NetWorthScreen')}
              accessibilityLabel={t('common.fieldValue', {field: t('accounts.netWorthTitle'), value: netWorth})}
              testID="net-worth-line"
            />
            {listed.length === 0 ? (
              // Owner copy pending (P4-C7): Money with no held account said nothing at all.
              <EmptyState
                colors={colors}
                type="Accounts"
                message={t('money.noAccounts')}
                action={{label: t('accounts.add'), onPress: addAccount}}
              />
            ) : (
              <>
                <AccountHeadingList headings={headings} />
                {/* M3: rename a heading here as on Debts; every account under it follows. */}
                <EditHeadingsLink
                  onPress={() =>
                    editHeadings(
                      groups.map(({key, label, items}) => ({
                        key,
                        label,
                        rows: {accountIds: items.map(account => account.accountId), debtorIds: []},
                      })),
                    )
                  }
                />
              </>
            )}
          </>
        ) : null}
      </ScrollView>
      <AddFab
        kind="account"
        onPress={addAccount}
        label={t('accounts.add')}
        colors={colors}
        scrolledAway={fabScroll.fabAway}
      />
    </PrimaryView>
  );
};
