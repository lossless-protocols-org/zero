import React, {useMemo, useState} from 'react';
import {ScrollView, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {EmptyState} from '../../../../ui/atoms/EmptyState';
import {AddFab} from '../../../../ui/atoms/AddFab';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {SummaryFigure} from '../../../../ui/molecules/SummaryFigure';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {SectionHeader} from '../../../../ui/molecules/SectionHeader';
import {Row} from '../../../../ui/molecules/Row';
import {useCommitments} from '../../../../ui/hooks/useCommitments';
import {useComingUp, useComingUpActions, type ComingUpRow} from '../../../../ui/hooks/useComingUp';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFabScroll} from '../../../../ui/hooks/useFabScroll';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {goBack, navigate} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import type {RuleTarget} from '../../../../domain/recurrence';
import {foldByRule, type FoldedDue} from '../../../../domain/commitments';
import type {ParseKeys} from 'i18next';
import {useRecurring} from '../../hooks/useRecurring';
import {RuleRow} from '../../components/RuleRow';
import {DueCard} from '../../components/DueCard';
import {KIND_LABEL, MOVE_TINT} from '../../ruleCopy';
import {gs} from '../../../../ui/globalStyles';

/** "Everything that repeats", grouped as Home's flows are: money in, spent, and moves (board a-comingup). */
const GROUPS: ReadonlyArray<{target: RuleTarget; label: ParseKeys}> = [
  {target: 'income', label: 'recurring.groupIn'},
  {target: 'expense', label: 'recurring.groupSpent'},
  {target: 'transfer', label: 'recurring.groupMoves'},
];

/**
 * What is coming up (3.0, plan P9; canvas 2026-11-21, board a-comingup):
 * what is still to pay before the month is out, as a plan in no total; what
 * waits for the user; each occurrence before the month's end (swipe right:
 * Paid, left: Skip); and everything that repeats, grouped Money in, Spent,
 * Moves. Every way of making an entry here is a deliberate tap or swipe.
 */
export const RecurringScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const fabScroll = useFabScroll();
  const {behind, asks, addMissed, skipMissed, skipAsk} = useRecurring();
  const {still, nextStart, bills, cardBills} = useCommitments(true);
  // A rule that comes several times before the month is out is one line with its sum ("Milk, 3 more times").
  // F139: an occurrence that waits for its amount is listed under "needs you" only, not again under
  // "Before"; the figure above still counts it as it did ("+1 varies").
  const folded = useMemo(() => {
    const asked = new Set(asks.map(ask => `${ask.ruleId}:${ask.index}`));
    return foldByRule(still.items.filter(item => !asked.has(`${item.ruleId}:${item.index}`)));
  }, [still.items, asks]);
  const coming = useComingUp(folded, true);
  const {rules, rows, categoryOf, accountName, isOwedAccount} = coming;
  const {paid, skip} = useComingUpActions();
  const [showRules, setShowRules] = useState(true);
  // B3 (manual-2026-12 F137): "Before <date>" folds as "Everything that repeats" does.
  const [showBefore, setShowBefore] = useState(true);
  const byTarget = useMemo(
    () => new Map(GROUPS.map(({target}) => [target, rules.filter(rule => rule.target === target)])),
    [rules],
  );
  const ruleById = useMemo(() => new Map(rules.map(rule => [rule.id, rule])), [rules]);
  const before = formatDisplayDate(nextStart, 'dayMonth');
  const waiting = behind.length + asks.length;

  /** P5-L4 (D-J): into a card or a loan, "Pay <card> bill"; between held accounts, "Move to <account>". */
  const moveWords = (toAccount: string, paysBill: boolean): string =>
    toAccount === ''
      ? t(KIND_LABEL.transfer)
      : paysBill
        ? t('recurring.payBill', {account: toAccount})
        : t('recurring.moveTo', {account: toAccount});

  /** What a row is: its category, or where a move goes. */
  const whatOf = (row: ComingUpRow<FoldedDue>): string =>
    row.due.target === 'transfer' ? moveWords(row.toAccount, row.paysBill) : (row.category?.name ?? '');

  const moreOf = (row: ComingUpRow<FoldedDue>): string =>
    row.due.more === 0
      ? ''
      : row.due.sum === null
        ? t('recurring.moreTimesOnly', {count: row.due.more})
        : t('recurring.thenMoreInAll', {count: row.due.more, amount: formatAmount(row.due.sum)});

  /** The one line (owner walk 2026-12-12): "Subscriptions · 14 Dec", then a folded run's "then 2 more, ₹1,260 in all". */
  const lineOf = (row: ComingUpRow<FoldedDue>): string =>
    [whatOf(row), formatDisplayDate(row.due.day, 'dayMonth'), moreOf(row)].filter(Boolean).join(' · ');

  /** What a screen reader hears: the day, the kind, the line's words and the account (P5-H3). */
  const spokenOf = (row: ComingUpRow<FoldedDue>): string =>
    [
      row.when,
      row.due.target === 'transfer' ? '' : t(KIND_LABEL[row.due.target]),
      whatOf(row),
      moreOf(row),
      row.account,
    ]
      .filter(Boolean)
      .join(' · ');

  const addRule = () => navigate('RuleFormScreen', {});

  // CU4: the value is the first occurrence, the one Paid writes; the run's sum is on the line.
  const amountOf = (row: ComingUpRow<FoldedDue>): string =>
    row.due.amount === null ? t('recurring.variesShort') : formatAmount(row.due.amount);

  /** A rule's tile: its category's icon and colour, as Home's rows; a move's arrows. */
  const tileOf = (target: RuleTarget, categoryId: string) => {
    const category = target === 'transfer' ? undefined : categoryOf(categoryId);
    return target === 'transfer'
      ? {icon: 'arrow-left-right' as const, tint: MOVE_TINT}
      : {dynamicIcon: category?.icon || 'circle-dot', tint: category?.color || undefined};
  };
  const needsYouTag = {label: t('debtsTab.needsYouTag'), tone: 'attention' as const};

  // The figure's one sub-line, as Home's and Reports' (SummaryFigure companion): what varies, then
  // D-L's card bills and H3's spending bills (Home's "Spending bills" figure, found here on arrival).
  const companion = [
    still.varies.length > 0 ? t('recurring.plusVary', {count: still.varies.length}) : '',
    cardBills > 0 ? t('recurring.includesCardBills', {amount: formatAmount(cardBills)}) : '',
    bills > 0 ? t('recurring.spendingBills', {amount: formatAmount(bills)}) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <PrimaryView colors={colors}>
      <AppBar variant="pushed" title={t('recurring.title')} onBack={goBack} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={gs.pb80}
        onScroll={fabScroll.onScroll}
        scrollEventThrottle={fabScroll.scrollEventThrottle}>
        {rules.length === 0 ? (
          <EmptyState
            colors={colors}
            type="Recurring"
            message={t('recurring.emptyBody')}
            action={{label: t('recurring.add'), onPress: addRule}}
          />
        ) : (
          // P5-C1: one figure, what is still to pay before the month is out. D-I: that it is a plan
          // in no total is said once, as a chip; the names that vary are on their rows ("Varies").
          <SummaryFigure
            label={
              still.items.length > 0
                ? t('recurring.stillToPayBefore', {date: before})
                : t('recurring.nothingToPay', {date: before})
            }
            figure={still.items.length > 0 ? formatAmount(still.total) : undefined}
            companion={companion || undefined}>
            <View style={gs.mt8}>
              <HintDisclosure
                id="recurring.planNote"
                mode="required"
                text={t('recurring.planNote')}
                short={t('recurring.plansChip')}
              />
            </View>
          </SummaryFigure>
        )}

        {waiting > 0 ? <SectionHeader title={t('recurring.needsYou', {count: waiting})} tone="attention" /> : null}
        {asks.map(ask => {
          const rule = ruleById.get(ask.ruleId);
          const category = rule && ask.target !== 'transfer' ? categoryOf(rule.categoryId) : undefined;
          const due = t('recurring.dueOn', {date: formatDisplayDate(ask.day, 'dayMonth')});
          const what =
            ask.target === 'transfer'
              ? moveWords(rule ? accountName(rule.toAccountId) : '', rule ? isOwedAccount(rule.toAccountId) : false)
              : (category?.name ?? '');
          // C30 (F121): a rule with no name (money in may have none) is called by its category.
          const title = ask.title || (category?.name ?? '');
          const confirm = () => navigate('ConfirmRecurringScreen', {ruleId: ask.ruleId, index: ask.index});
          return (
            <DueCard
              key={`${ask.ruleId}:${ask.index}`}
              rowKey={`ask:${ask.ruleId}:${ask.index}`}
              {...tileOf(ask.target, rule?.categoryId ?? '')}
              title={title}
              subtitle={[what, due].filter(Boolean).join(' · ')}
              value={t('recurring.variesShort')}
              tag={needsYouTag}
              // The amount is what it waits for: a tap opens Enter amount.
              onPress={confirm}
              primary={{label: t('recurring.confirm'), icon: 'pencil', run: confirm}}
              secondary={{label: t('recurring.skip'), icon: 'x', run: () => logRejection(skipAsk({...ask, title}))}}
              accessibilityLabel={[
                title,
                t('debtsTab.needsYouTag'),
                t(KIND_LABEL[ask.target]),
                what,
                due,
                t('recurring.variesLower'),
              ]
                .filter(Boolean)
                .join(', ')}
            />
          );
        })}
        {behind.map(missed => {
          const rule = ruleById.get(missed.ruleId);
          const title = missed.title || (categoryOf(rule?.categoryId ?? '')?.name ?? '');
          const line = t('recurring.missedLine', {count: missed.missed});
          return (
            <DueCard
              key={missed.ruleId}
              rowKey={`missed:${missed.ruleId}`}
              {...tileOf(rule?.target ?? 'expense', rule?.categoryId ?? '')}
              title={title}
              subtitle={line}
              tag={needsYouTag}
              // Two ways out and neither is the obvious one: a tap opens the menu of both.
              primary={{
                label: t('recurring.missedAdd'),
                icon: 'check',
                run: () => logRejection(addMissed(missed.ruleId)),
              }}
              secondary={{
                label: t('recurring.missedSkip'),
                icon: 'x',
                run: () => logRejection(skipMissed(missed.ruleId)),
              }}
              accessibilityLabel={[title, t('debtsTab.needsYouTag'), line].filter(Boolean).join(', ')}
            />
          );
        })}

        {/* The sum is the figure above: the heading does not say it again (B5 new #3). B3 (F137): it folds. */}
        {rows.length > 0 ? (
          <SectionHeader
            title={t('recurring.before', {date: before})}
            onPress={() => setShowBefore(shown => !shown)}
            expanded={showBefore}
          />
        ) : null}
        {showBefore
          ? rows.map(row => {
              const amount = amountOf(row);
              const key = `${row.due.ruleId}:${row.due.index}`;
              const label = t('recurring.dueA11y', {title: row.title, when: spokenOf(row), amount});
              const tile = tileOf(row.due.target, row.category?.id ?? '');
              const figure = row.due.amount === null ? {value: amount} : {amount};
              const open = () => navigate('RuleFormScreen', {ruleId: row.due.ruleId});
              return row.actionable ? (
                <DueCard
                  key={key}
                  rowKey={key}
                  {...tile}
                  title={row.title}
                  subtitle={lineOf(row)}
                  {...figure}
                  onPress={open}
                  // CU4: each names the day it acts on, the first of a folded row's run. H13: a full swipe pays.
                  primary={{
                    label: t('recurring.paidOn', {date: formatDisplayDate(row.due.day, 'dayMonth')}),
                    icon: 'check',
                    run: () => logRejection(paid(row)),
                  }}
                  secondary={{
                    label: t('recurring.skipOn', {date: formatDisplayDate(row.due.day, 'dayMonth')}),
                    icon: 'x',
                    run: () => logRejection(skip(row)),
                  }}
                  primaryOnSwipe
                  accessibilityLabel={label}
                />
              ) : (
                <Row
                  key={key}
                  container="card"
                  appearance="planned"
                  {...tile}
                  title={row.title}
                  subtitle={lineOf(row)}
                  {...figure}
                  amountColor={colors.primaryText}
                  onPress={open}
                  chevron={false}
                  accessibilityLabel={label}
                />
              );
            })
          : null}

        {rules.length > 0 ? (
          <SectionHeader
            title={t('recurring.allRulesCount', {total: rules.length})}
            onPress={() => setShowRules(shown => !shown)}
            expanded={showRules}
          />
        ) : null}
        {rules.length > 0 && showRules
          ? GROUPS.map(({target, label}) => {
              const group = byTarget.get(target) ?? [];
              return group.length === 0 ? null : (
                <View key={target}>
                  <SectionHeader title={t(label)} />
                  {group.map(rule => (
                    <RuleRow
                      key={rule.id}
                      rule={rule}
                      category={target === 'transfer' ? undefined : categoryOf(rule.categoryId)}
                      toAccount={target === 'transfer' ? accountName(rule.toAccountId) : ''}
                      paysBill={target === 'transfer' && isOwedAccount(rule.toAccountId)}
                      onPress={() => navigate('RuleFormScreen', {ruleId: rule.id})}
                    />
                  ))}
                </View>
              );
            })
          : null}
      </ScrollView>
      <AddFab
        kind="rule"
        onPress={addRule}
        label={t('recurring.add')}
        colors={colors}
        scrolledAway={fabScroll.fabAway}
        aboveSafeArea
      />
    </PrimaryView>
  );
};
