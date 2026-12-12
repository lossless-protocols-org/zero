import {ScrollView, View} from 'react-native';
import React, {useCallback, useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {AddFab} from '../../../../ui/atoms/AddFab';
import {useShownParts} from '../../../../ui/hooks/useShownParts';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {SummaryFigure} from '../../../../ui/molecules/SummaryFigure';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {AccountHeadingList, type AccountHeading} from '../../../../ui/molecules/AccountHeadingList';
import {navigate} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {EmptyState} from '../../../../ui/atoms/EmptyState';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFabScroll} from '../../../../ui/hooks/useFabScroll';
import {useDataError} from '../../../../ui/hooks/useDataError';
import {useAccountRowActions} from '../../../../ui/hooks/useAccountRowActions';
import type {RowExtraAction} from '../../../../ui/hooks/useRowActions';
import {standingWords, toneOf} from '../../../../ui/accountWords';
import {fromMoneyUnits} from '../../../../domain/money';
import {useToday} from '../../../../ui/hooks/useFreshWhileFocused';
import {usePersonRowActions} from '../../hooks/usePersonRowActions';
import {useEditHeadings} from '../../hooks/useEditHeadings';
import {useDebts, type DebtsRow} from './useDebts';
import {headingSubtotalOf} from '../../headingSubtotal';
import {EditHeadingsLink} from '../../components/EditHeadingsLink';
import {gs} from '../../../../ui/globalStyles';

/** Thunk domains the Debts tab loads from. */
const DEBTS_DOMAINS = ['debtor', 'debt', 'user'];

/**
 * The net figure's label from the net in units (above zero, owed to you):
 * P5-L2, D-B the label says which way; C31 at zero, neither way is said.
 */
const owedLabelKey = (netUnits: number) =>
  netUnits === 0
    ? 'debtsTab.nothingOwedNetToday'
    : netUnits > 0
      ? 'debtsTab.owedToYouNetToday'
      : 'debtsTab.youOweNetToday';

/**
 * The Debts tab (boards a-debts, a-free-debts; design audit 2026-12 D19,
 * P4-H17, P5-D1, P5-D2, P5-L2). With Pro: one SummaryFigure, what you owe
 * net (or what is owed to you net: the label says which, the figure is
 * positive, ruling D-B) with its two parts as the split (thesis S5), then
 * the owed accounts and the people together under the owner's headings,
 * each heading with its subtotal in words ("Cards you owe ₹2,82,750").
 * Without Pro: no net worth and no accounts (§1A.2), the split only, the
 * people under their headings, and why there is no net worth as a required
 * chip (D-I). Rows add up to their heading, headings to the figure above. Tap opens a row; swipe
 * right edits, left deletes (asks first). The plus adds to Debts.
 */
export const DebtsScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const fabScroll = useFabScroll();
  const formatAmount = useFormatAmount();
  const shown = useShownParts(); // FMT-005: subtotal parts that add up as shown
  const {pro, ready, headings, above, below, empty} = useDebts();
  // "With people, 7 Dec": today, moved at midnight and on a return on a new day (F109b).
  const today = useToday();
  const accountActions = useAccountRowActions();
  const personActions = usePersonRowActions();
  // A failed load is not "no debts yet": the banner says so.
  const dataError = useDataError(DEBTS_DOMAINS);

  const add = useCallback(() => {
    if (pro) {
      navigate('AccountFormScreen', {side: 'owed'});
    } else {
      navigate('AddDebtorScreen');
    }
  }, [pro]);
  const editHeadings = useEditHeadings(add);

  const youOwe = fromMoneyUnits(-below);
  const owedToYou = fromMoneyUnits(above);
  const owed = fromMoneyUnits(-(above + below));

  const settleAction = useCallback(
    (debtorId: string): RowExtraAction[] => [
      {
        name: 'settle',
        label: t('debtsTab.settleUp'),
        icon: 'handshake',
        onPress: () => navigate('SettleScreen', {debtorId}),
      },
    ],
    [t],
  );

  const rowOf = useCallback(
    (row: DebtsRow) => {
      const amount = formatAmount(Math.abs(row.balance));
      const {account} = row;
      return {
        key: row.key,
        icon: row.icon || (row.kind === 'person' ? 'user' : 'credit-card'),
        iconColor: row.color || undefined,
        title: row.name,
        subtitle: row.subtitle,
        tag: row.tag,
        amount,
        amountColor: toneOf(row.balance, colors),
        amountNote: row.direction,
        accessibilityLabel: [
          row.name,
          row.subtitle,
          row.tag?.label,
          standingWords(formatAmount, 'owed', row.balance, t),
        ]
          .filter(Boolean)
          .join(', '),
        onPress: () => {
          if (account) {
            navigate('AccountScreen', {accountId: account.accountId});
          } else if (pro) {
            navigate('AccountScreen', {debtorId: row.id});
          } else {
            navigate('IndividualDebtsScreen', {debtorId: row.id});
          }
        },
        onEdit: () => (account ? accountActions.edit(account) : personActions.edit(row.id)),
        onDelete: () =>
          logRejection(
            account
              ? accountActions.remove(account)
              : personActions.remove({id: row.id, name: row.name, entries: row.entries}).then(() => undefined),
          ),
        editLabel: t('common.edit'),
        deleteLabel: t('common.delete'),
        // P5-J3: a person with something standing settles from the row's menu (3 taps); swipes stay edit/delete.
        extraActions: row.kind === 'person' && row.balance !== 0 ? settleAction(row.id) : [],
        testID: `debts-${row.key}`,
      };
    },
    [formatAmount, colors, t, pro, accountActions, personActions, settleAction],
  );

  const listed = useMemo(
    (): AccountHeading[] =>
      headings.map(heading => {
        // In words: one part, or both when its rows have both signs (S5).
        const subtotal = headingSubtotalOf('owed', shown(heading), t, formatAmount, colors);
        return {
          key: heading.key,
          label: heading.label,
          subtotal: subtotal.text,
          subtotalColor: subtotal.color,
          rows: heading.rows.map(rowOf),
        };
      }),
    [headings, t, formatAmount, colors, rowOf, shown],
  );

  const openEditHeadings = () =>
    editHeadings(
      headings.map(heading => ({
        key: heading.key,
        label: heading.label,
        rows: {accountIds: heading.accountIds, debtorIds: heading.debtorIds},
      })),
    );

  const date = formatDisplayDate(today, 'dayMonth');
  // P5-L2, D-B: the label says which way (none at zero, C31); the figure is positive either way.
  const owedLabel = t(owedLabelKey(above + below), {date});
  // Owed is the sign-turned total, so its tone is the tone of what is held against it.
  const owedColor = toneOf(-owed, colors);
  // The two parts (thesis S5), the same on both tiers; P5-D1: no sentence that asks the reader to subtract.
  const split = {
    start: {
      label: t('accounts.lineYouOwe'),
      amount: formatAmount(youOwe),
      color: youOwe !== 0 ? colors.owed : undefined,
    },
    end: {
      label: t('accounts.lineOwedToYou'),
      amount: formatAmount(owedToYou),
      color: owedToYou !== 0 ? colors.positive : undefined,
    },
  };

  return (
    <PrimaryView colors={colors} useBottomPadding={false} useSidePadding={false}>
      <View style={gs.px16}>
        <AppBar variant="tab" title={t('debts.title')} />
        <DataErrorBanner domains={DEBTS_DOMAINS} />
      </View>
      <ScrollView
        testID="debts-scroll"
        contentContainerStyle={[gs.px16, gs.pb100]}
        showsVerticalScrollIndicator={false}
        onScroll={fabScroll.onScroll}
        scrollEventThrottle={fabScroll.scrollEventThrottle}>
        {ready && !empty && pro ? (
          <SummaryFigure
            testID="debts-owed"
            label={owedLabel}
            figure={formatAmount(Math.abs(owed))}
            figureColor={owedColor}
            split={split}
          />
        ) : null}
        {ready && !empty && !pro ? (
          // P4-H17: without Pro, the split only: no net figure (no net worth in Free).
          <SummaryFigure testID="debts-people" label={t('debtsTab.withPeopleToday', {date})} split={split} />
        ) : null}
        <AccountHeadingList headings={listed} />
        {!empty ? <EditHeadingsLink onPress={openEditHeadings} /> : null}
        {!empty && !pro ? (
          // P5-D2, ruling D-I: the honesty note in full on the first views, then a chip that stays.
          <View style={gs.px3}>
            <HintDisclosure
              id="debts-no-net-worth"
              mode="required"
              text={t('debtsTab.noNetWorth')}
              short={t('debtsTab.noNetWorthShort')}
            />
          </View>
        ) : null}
        {empty && ready && !dataError ? (
          // D18: who goes here, and the one thing to do from here.
          <EmptyState
            colors={colors}
            type="Debts"
            message={pro ? t('debtsTab.emptyPro') : t('debtsTab.emptyFree')}
            action={{label: pro ? t('common.add') : t('debtor.addTitle'), onPress: add}}
          />
        ) : null}
      </ScrollView>
      <AddFab
        kind="person"
        onPress={add}
        label={t('debts.addToDebts')}
        colors={colors}
        scrolledAway={fabScroll.fabAway}
      />
    </PrimaryView>
  );
};
