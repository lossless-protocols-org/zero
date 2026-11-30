import React from 'react';
import {useTranslation} from 'react-i18next';
import {ListRow} from '../../../ui/molecules/ListRow';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import type {RuleData} from '../../../data/services/recurringService';
import type {RuleTarget} from '../../../domain/recurrence';
import type {ParseKeys} from 'i18next';
import {STATUS_LABEL, cadenceWord} from '../ruleCopy';
import {DayTile} from './DayTile';

interface RuleRowProps {
  rule: RuleData;
  /** The rule's category name ('' for a move). */
  category: string;
  /** A move's other end ('' for anything else). */
  toAccount: string;
  onPress: () => void;
}

const KIND_LABEL: Record<RuleTarget, ParseKeys> = {
  expense: 'recurring.kindSpent',
  income: 'recurring.kindIn',
  transfer: 'recurring.kindMove',
};

/**
 * One rule under "Everything that repeats" (board a-comingup): the day it
 * falls on, its name, "Spent · Subscriptions · monthly" or "Move · to ICICI
 * Coral · monthly", and its amount or "Varies". A rule that is not running
 * says why in place of how often, and is dimmed when paused or ended.
 */
export const RuleRow: React.FC<RuleRowProps> = ({rule, category, toAccount, onPress}) => {
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  const statusKey = STATUS_LABEL[rule.status];
  const how = statusKey === undefined ? cadenceWord(rule.cadence, rule.interval, t) : t(statusKey);
  const detail = [
    t(KIND_LABEL[rule.target]),
    rule.target === 'transfer' ? (toAccount ? t('recurring.toAccount', {account: toAccount}) : '') : category,
    how,
  ]
    .filter(Boolean)
    .join(' · ');
  const amount = rule.amount === null ? t('recurring.variesShort') : formatAmount(rule.amount);
  return (
    <ListRow
      tile={<DayTile day={rule.nextRun ?? rule.startDate} />}
      title={rule.title}
      subtitle={detail}
      value={amount}
      dimmed={rule.status === 'paused' || rule.status === 'ended'}
      onPress={onPress}
      chevron={false}
      accessibilityLabel={t('recurring.rowA11y', {title: rule.title, amount, schedule: detail})}
    />
  );
};
