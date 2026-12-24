import React from 'react';
import {useTranslation} from 'react-i18next';
import {Row} from '../../../ui/molecules/Row';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {formatDisplayDate} from '../../../platform/dateFormat';
import type {RuleData} from '../../../data/services/recurringService';
import type {CategoryRef} from '../../../domain/types';
import {KIND_LABEL, MOVE_TINT, STATUS_LABEL, cadenceWord} from '../ruleCopy';

interface RuleRowProps {
  rule: RuleData;
  /** The rule's category (undefined for a move): its icon, colour and name. */
  category: CategoryRef | undefined;
  /** A move's other end ('' for anything else). */
  toAccount: string;
  /** The move goes into a card or a loan: "Pay <card> bill" (P5-L4, D-J). */
  paysBill?: boolean;
  onPress: () => void;
}

/** This year, as the 'YYYY-MM-DD' day keys write it. */
const thisYear = (): string => String(new Date().getFullYear());

/**
 * One rule under "Everything that repeats" (board a-comingup), as the app's
 * card Row (owner walk 2026-12-12, Coming up r2): its category's icon, its
 * name, one line, "Subscriptions · monthly · next 14 Dec" ("Move to <fund> ·
 * …", "Pay <card> bill · …" into a card or a loan, P5-L4), and its amount or
 * "Varies". The group heading says Spent or Moves, so the line does not. A
 * rule that is not running says why in place of how often, and is dimmed
 * when paused or ended.
 */
export const RuleRow: React.FC<RuleRowProps> = ({rule, category, toAccount, paysBill = false, onPress}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const statusKey = STATUS_LABEL[rule.status];
  const how = statusKey === undefined ? cadenceWord(rule.cadence, rule.interval, t) : t(statusKey);
  // C32 (manual-2026-12 F134): the line says the next date in full. With its year when that is not
  // this year (launch fix run): "every 8 years · next 1 Dec" did not say which December.
  const next =
    statusKey === undefined && rule.nextRun
      ? t('recurring.nextOn', {
          date: formatDisplayDate(rule.nextRun, rule.nextRun.startsWith(`${thisYear()}-`) ? 'dayMonth' : 'date'),
        })
      : '';
  const what =
    rule.target !== 'transfer'
      ? (category?.name ?? '')
      : toAccount === ''
        ? t(KIND_LABEL.transfer)
        : paysBill
          ? t('recurring.payBill', {account: toAccount})
          : t('recurring.moveTo', {account: toAccount});
  // C30 (F121): a rule with no name (money in may have none) is called by its category; a move
  // has none, so by where it goes (B115).
  const title = rule.title || what;
  const detail = [what, how, next].filter(Boolean).join(' · ');
  const amount = rule.amount === null ? undefined : formatAmount(rule.amount);
  return (
    <Row
      container="card"
      icon={rule.target === 'transfer' ? 'arrow-left-right' : undefined}
      dynamicIcon={rule.target === 'transfer' ? undefined : category?.icon || 'circle-dot'}
      tint={rule.target === 'transfer' ? MOVE_TINT : category?.color || undefined}
      title={title}
      subtitle={detail}
      amount={amount}
      amountColor={colors.primaryText}
      value={amount === undefined ? t('recurring.variesShort') : undefined}
      dimmed={rule.status === 'paused' || rule.status === 'ended'}
      onPress={onPress}
      chevron={false}
      accessibilityLabel={t('recurring.rowA11y', {
        title,
        amount: amount ?? t('recurring.variesShort'),
        // The heading's word (Spent, Money in) is said here, as the line no longer shows it.
        schedule: [rule.target === 'transfer' ? '' : t(KIND_LABEL[rule.target]), detail].filter(Boolean).join(' · '),
      })}
    />
  );
};
