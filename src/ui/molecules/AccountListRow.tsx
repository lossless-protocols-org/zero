import React from 'react';
import {TouchableOpacity, View} from 'react-native';
import {Icon} from '../atoms/Icons';
import {PrimaryText} from '../atoms/PrimaryText';
import {Amount} from '../atoms/Amount';
import {SwipeableRow} from '../atoms/SwipeableRow';
import {useThemeColors} from '../hooks/useThemeColors';
import {gs} from '../globalStyles';

export interface AccountListRowProps {
  /** An icon name from data (the account's or the person's own). */
  icon: string;
  iconColor?: string;
  title: string;
  subtitle?: string;
  amount: string;
  amountColor?: string;
  /** Tap: opens the account. */
  onPress: () => void;
  /** Swipe right. Left out: the row does not swipe that way. */
  onEdit?: () => void;
  /** Swipe left; the caller asks before deleting. */
  onDelete?: () => void;
  editLabel?: string;
  deleteLabel?: string;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * One account (or one person) in a flat list on Money or Debts (boards
 * a-money, a-debts, a-swipe): its icon tile, its name, one quiet line, and
 * its balance. Tap opens it; swipe right edits, swipe left deletes, as every
 * flat list in zero does (owner rule 2026-11-21). The rows of a heading add
 * up to its subtotal (AccountHeadingList).
 */
export const AccountListRow: React.FC<AccountListRowProps> = ({
  icon,
  iconColor,
  title,
  subtitle,
  amount,
  amountColor,
  onPress,
  onEdit,
  onDelete,
  editLabel,
  deleteLabel,
  accessibilityLabel,
  testID,
}) => {
  const colors = useThemeColors();
  const label = accessibilityLabel ?? [title, subtitle, amount].filter(Boolean).join(', ');
  const card = (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={[gs.rounded12, gs.rowCenter, gs.px14, gs.py10, gs.minH55, {backgroundColor: colors.containerColor}]}>
      <View style={[gs.size36, gs.center, gs.rounded10, gs.mr10, {backgroundColor: colors.iconContainer}]}>
        <Icon dynamicName={icon || 'circle-dot'} size={18} color={iconColor || colors.primaryText} />
      </View>
      <View style={[gs.flex1, gs.gap2]}>
        <PrimaryText size={14} weight="medium" numberOfLines={1}>
          {title}
        </PrimaryText>
        {subtitle ? (
          // Wraps, never cut ("Last entry N…" at the largest text sizes, IOS-7).
          <PrimaryText size={11} color={colors.secondaryText}>
            {subtitle}
          </PrimaryText>
        ) : null}
      </View>
      <Amount size={14} weight="semibold" color={amountColor ?? colors.primaryText} style={gs.ml10}>
        {amount}
      </Amount>
    </TouchableOpacity>
  );
  if (!onEdit && !onDelete) {
    return <View style={gs.mb5}>{card}</View>;
  }
  return (
    <View style={gs.mb5}>
      <SwipeableRow
        onEdit={onEdit}
        onDelete={onDelete}
        editLabel={editLabel}
        deleteLabel={deleteLabel}
        menuTitle={title}
        accessibilityLabel={label}
        colors={colors}>
        {card}
      </SwipeableRow>
    </View>
  );
};
