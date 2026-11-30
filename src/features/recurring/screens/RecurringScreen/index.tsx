import React, {useMemo, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {Amount} from '../../../../ui/atoms/Amount';
import {Icon} from '../../../../ui/atoms/Icons';
import {SwipeableRow} from '../../../../ui/atoms/SwipeableRow';
import {ListSection} from '../../../../ui/molecules/ListSection';
import {ListRow} from '../../../../ui/molecules/ListRow';
import {useCommitments} from '../../../../ui/hooks/useCommitments';
import {useComingUp, useComingUpActions, type ComingUpRow} from '../../../../ui/hooks/useComingUp';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {goBack, navigate} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import type {RuleTarget} from '../../../../domain/recurrence';
import {foldByRule, type FoldedDue} from '../../../../domain/commitments';
import type {ParseKeys} from 'i18next';
import {useRecurring} from '../../hooks/useRecurring';
import {RuleRow} from '../../components/RuleRow';
import {DayTile} from '../../components/DayTile';
import {gs} from '../../../../ui/globalStyles';

/** "Everything that repeats", grouped as Home's flows are: money in, spent, and moves (board a-comingup). */
const GROUPS: ReadonlyArray<{target: RuleTarget; label: ParseKeys}> = [
  {target: 'income', label: 'recurring.groupIn'},
  {target: 'expense', label: 'recurring.groupSpent'},
  {target: 'transfer', label: 'recurring.groupMoves'},
];

const KIND_LABEL: Record<RuleTarget, ParseKeys> = {
  expense: 'recurring.kindSpent',
  income: 'recurring.kindIn',
  transfer: 'recurring.kindMove',
};

/** A pill under a row that waits for the user: Skip (quiet) or the way forward (dark). */
const Pill: React.FC<{label: string; strong?: boolean; onPress: () => void}> = ({label, strong = false, onPress}) => {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        gs.rounded12,
        gs.px14,
        gs.center,
        styles.pill,
        {backgroundColor: strong ? colors.primaryText : colors.secondaryBackground},
      ]}>
      <PrimaryText size={13} weight="semibold" color={strong ? colors.buttonText : colors.primaryText}>
        {label}
      </PrimaryText>
    </Pressable>
  );
};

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
  const {behind, asks, addMissed, skipMissed, skipAsk} = useRecurring();
  const {still, nextStart} = useCommitments(true);
  // A rule that comes several times before the month is out is one line with its sum ("Milk, 3 more times").
  const folded = useMemo(() => foldByRule(still.items), [still.items]);
  const coming = useComingUp(folded, true);
  const {rules, rows, categoryOf, accountName} = coming;
  const {paid, skip} = useComingUpActions();
  const [showRules, setShowRules] = useState(true);
  const byTarget = useMemo(
    () => new Map(GROUPS.map(({target}) => [target, rules.filter(rule => rule.target === target)])),
    [rules],
  );
  const ruleById = useMemo(() => new Map(rules.map(rule => [rule.id, rule])), [rules]);
  const before = formatDisplayDate(nextStart, 'dayMonth');
  const waiting = behind.length + asks.length;

  /** "Spent · Subscriptions · tomorrow · Jupiter", "Move to ICICI Coral · 24 Nov". */
  const detailOf = (row: ComingUpRow<FoldedDue>): string => {
    const when = row.due.more > 0 ? t('recurring.moreTimes', {when: row.when, count: row.due.more}) : row.when;
    return (
      row.due.target === 'transfer'
        ? [row.toAccount ? t('recurring.moveTo', {account: row.toAccount}) : t(KIND_LABEL.transfer), when]
        : [t(KIND_LABEL[row.due.target]), row.category?.name, when, row.account]
    )
      .filter(Boolean)
      .join(' · ');
  };

  const amountOf = (row: ComingUpRow<FoldedDue>): string =>
    row.due.sum === null ? t('recurring.variesShort') : formatAmount(row.due.sum);

  return (
    <PrimaryView colors={colors}>
      <View style={[gs.mb20, gs.mt20]}>
        <AppHeader
          onPress={goBack}
          colors={colors}
          text={t('recurring.title')}
          rightAction={
            <TouchableOpacity
              onPress={() => navigate('RuleFormScreen', {})}
              accessibilityRole="button"
              accessibilityLabel={t('recurring.add')}
              style={gs.minTouch}>
              <Icon name="plus" size={22} color={colors.primaryText} />
            </TouchableOpacity>
          }
        />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={gs.pb80}>
        {rules.length === 0 ? (
          <View style={[gs.py12, gs.mb15]}>
            <PrimaryText size={15} weight="semibold" style={gs.mb5}>
              {t('recurring.emptyTitle')}
            </PrimaryText>
            <PrimaryText size={13} color={colors.secondaryText} style={gs.mb15}>
              {t('recurring.emptyBody')}
            </PrimaryText>
            <PrimaryButton
              onPress={() => navigate('RuleFormScreen', {})}
              colors={colors}
              buttonTitle={t('recurring.add')}
            />
          </View>
        ) : (
          <View style={[gs.py12, gs.px14, gs.rounded12, {backgroundColor: colors.containerColor}]}>
            <PrimaryText size={11} color={colors.secondaryText} style={styles.small}>
              {still.items.length > 0
                ? t('recurring.stillToPay', {date: before})
                : t('recurring.nothingToPay', {date: before})}
            </PrimaryText>
            {still.items.length > 0 ? (
              <Amount size={24} weight="bold" style={styles.big}>
                {formatAmount(still.total)}
              </Amount>
            ) : null}
            {still.varies.length > 0 ? (
              <PrimaryText size={11} color={colors.secondaryText} style={styles.small}>
                {t('money.plusVaries', {titles: still.varies.join(', ')})}
              </PrimaryText>
            ) : null}
            <PrimaryText size={11} color={colors.secondaryText} style={styles.small}>
              {t('recurring.planNote')}
            </PrimaryText>
          </View>
        )}

        {waiting > 0 ? (
          <ListSection title={t('recurring.needsYou', {count: waiting})} tone="attention" style={styles.section}>
            {asks.map(ask => {
              const rule = ruleById.get(ask.ruleId);
              const due = t('recurring.dueOn', {date: formatDisplayDate(ask.day, 'dayMonth')});
              const toAccount = rule ? accountName(rule.toAccountId) : '';
              const detail = (
                ask.target === 'transfer'
                  ? [toAccount ? t('recurring.moveTo', {account: toAccount}) : t(KIND_LABEL.transfer), due]
                  : [t(KIND_LABEL[ask.target]), rule ? categoryOf(rule.categoryId)?.name : '', due]
              )
                .concat(t('recurring.variesLower'))
                .filter(Boolean)
                .join(' · ');
              return (
                <View key={`${ask.ruleId}:${ask.index}`}>
                  <ListRow tile={<DayTile day={ask.day} />} title={ask.title} subtitle={detail} />
                  <View style={[gs.row, gs.gap8, gs.px14, styles.pills]}>
                    <Pill label={t('recurring.skip')} onPress={() => logRejection(skipAsk(ask))} />
                    <Pill
                      label={t('recurring.confirm')}
                      strong
                      onPress={() => navigate('ConfirmRecurringScreen', {ruleId: ask.ruleId, index: ask.index})}
                    />
                  </View>
                </View>
              );
            })}
            {behind.map(rule => (
              <View key={rule.ruleId}>
                <ListRow
                  icon="alert-circle"
                  iconColor={colors.accentOrange}
                  title={rule.title}
                  subtitle={t('recurring.missedLine', {count: rule.missed})}
                />
                <View style={[gs.row, gs.gap8, gs.px14, styles.pills]}>
                  <Pill label={t('recurring.missedSkip')} onPress={() => logRejection(skipMissed(rule.ruleId))} />
                  <Pill label={t('recurring.missedAdd')} strong onPress={() => logRejection(addMissed(rule.ruleId))} />
                </View>
              </View>
            ))}
          </ListSection>
        ) : null}

        <ListSection
          title={t('recurring.before', {date: before})}
          trailing={rows.length > 0 ? formatAmount(still.total) : undefined}
          style={styles.section}>
          {rows.map(row => {
            const amount = amountOf(row);
            const detail = detailOf(row);
            const line = (
              <ListRow
                tile={<DayTile day={row.due.day} />}
                title={row.due.title}
                subtitle={detail}
                value={amount}
                onPress={() => navigate('RuleFormScreen', {ruleId: row.due.ruleId})}
                chevron={false}
                accessibilityLabel={t('recurring.dueA11y', {title: row.due.title, when: detail, amount})}
              />
            );
            return row.actionable ? (
              <SwipeableRow
                key={`${row.due.ruleId}:${row.due.index}`}
                rowKey={`${row.due.ruleId}:${row.due.index}`}
                onEdit={() => logRejection(paid(row))}
                onDelete={() => logRejection(skip(row))}
                editLabel={t('recurring.paid')}
                deleteLabel={t('recurring.skip')}
                editIcon="check"
                deleteIcon="x"
                menuTitle={row.due.title}
                accessibilityLabel={t('recurring.dueA11y', {title: row.due.title, when: detail, amount})}
                colors={colors}>
                {line}
              </SwipeableRow>
            ) : (
              <View key={`${row.due.ruleId}:${row.due.index}`}>{line}</View>
            );
          })}
        </ListSection>

        {rules.length > 0 ? (
          <View>
            <TouchableOpacity
              onPress={() => setShowRules(shown => !shown)}
              accessibilityRole="button"
              accessibilityState={{expanded: showRules}}
              style={[gs.rowBetweenCenter, styles.toggle]}>
              <PrimaryText size={14} weight="medium">
                {t('recurring.allRulesCount', {total: rules.length})}
              </PrimaryText>
              <Icon name={showRules ? 'chevron-down' : 'chevron-right'} size={16} color={colors.primaryText} />
            </TouchableOpacity>
            {showRules
              ? GROUPS.map(({target, label}) => (
                  <ListSection key={target} title={t(label)} style={styles.section}>
                    {(byTarget.get(target) ?? []).map(rule => (
                      <RuleRow
                        key={rule.id}
                        rule={rule}
                        category={target === 'transfer' ? '' : (categoryOf(rule.categoryId)?.name ?? '')}
                        toAccount={target === 'transfer' ? accountName(rule.toAccountId) : ''}
                        onPress={() => navigate('RuleFormScreen', {ruleId: rule.id})}
                      />
                    ))}
                  </ListSection>
                ))
              : null}
          </View>
        ) : null}
      </ScrollView>
    </PrimaryView>
  );
};

const styles = StyleSheet.create({
  small: {lineHeight: 15},
  big: {lineHeight: 32},
  section: {marginTop: 20},
  pills: {paddingBottom: 12},
  pill: {height: 36},
  toggle: {minHeight: 48, marginTop: 12},
});
