import React from 'react';
import {StyleSheet, View} from 'react-native';
import {Row, rowCardGap} from './Row';
import {SwipeableRow} from '../atoms/SwipeableRow';
import type {RowExtraAction} from '../hooks/useRowActions';
import {useThemeColors} from '../hooks/useThemeColors';
import {PrimaryText} from '../atoms/PrimaryText';
import {RADIUS, SPACE} from '../globalStyles';

/** A small chip after the name: a state that needs the owner (an overdue bill), in the `attention` role (D11). */
export interface RowTag {
  label: string;
  tone: 'attention';
}

/** The tag chip after a row's title ("Needs you"): Debts' and Coming up's one look (owner walk 2026-12-12). */
export const RowTagChip: React.FC<{tag: RowTag}> = ({tag}) => {
  const colors = useThemeColors();
  return (
    <View testID="row-tag" style={[styles.tag, {backgroundColor: colors[tag.tone]}]}>
      <PrimaryText token="micro" color={colors.onInk} numberOfLines={1}>
        {tag.label}
      </PrimaryText>
    </View>
  );
};

export interface AccountListRowProps {
  /** An icon name from data (the account's or the person's own). */
  icon: string;
  iconColor?: string;
  title: string;
  subtitle?: string;
  tag?: RowTag;
  amount: string;
  amountColor?: string;
  /** A small line under the amount: which way it goes, where the heading holds both (Debts). */
  amountNote?: string;
  /** Tap: opens the account. */
  onPress: () => void;
  /** Swipe right. Left out: the row does not swipe that way. */
  onEdit?: () => void;
  /** Swipe left; the caller asks before deleting. */
  onDelete?: () => void;
  editLabel?: string;
  deleteLabel?: string;
  /** More actions in the row's menu (P5-J3: a person's Settle up). */
  extraActions?: readonly RowExtraAction[];
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * One account (or one person) in a flat list on Money or Debts (boards
 * a-money, a-debts, a-swipe): its icon tile, its name, one quiet line, and
 * its balance, as a card Row (X13); a `tag` chip after the name when it needs the owner (D11). Tap opens it; swipe right edits, swipe left deletes, as every
 * flat list in zero does (owner rule 2026-11-21). The rows of a heading add
 * up to its subtotal (AccountHeadingList).
 */
export const AccountListRow: React.FC<AccountListRowProps> = ({
  icon,
  iconColor,
  title,
  subtitle,
  amountNote,
  tag,
  amount,
  amountColor,
  onPress,
  onEdit,
  onDelete,
  editLabel,
  deleteLabel,
  extraActions,
  accessibilityLabel,
  testID,
}) => {
  const colors = useThemeColors();
  const label = accessibilityLabel ?? [title, subtitle, tag?.label, amount].filter(Boolean).join(', ');
  const swipes = Boolean(onEdit || onDelete);
  const row = (
    <Row
      container="card"
      gapBelow={!swipes}
      // F124: in a SwipeableRow the tap is the SwipeableRow's, so the touch that starts a long press
      // reaches its menu; a Row with its own onPress took the touch and opened the account instead.
      onPress={swipes ? undefined : onPress}
      accessible={!swipes}
      chevron={false}
      accessibilityLabel={label}
      testID={testID}
      dynamicIcon={icon || 'circle-dot'}
      tint={iconColor || undefined}
      title={title}
      titleAccessory={tag ? <RowTagChip tag={tag} /> : undefined}
      subtitle={subtitle}
      amount={amount}
      amountNote={amountNote}
      amountColor={amountColor ?? colors.primaryText}
    />
  );
  if (!swipes) {
    return row;
  }
  return (
    <View style={rowCardGap}>
      <SwipeableRow
        onPress={onPress}
        onEdit={onEdit}
        onDelete={onDelete}
        editLabel={editLabel}
        deleteLabel={deleteLabel}
        extraActions={extraActions}
        menuTitle={title}
        accessibilityLabel={label}
        colors={colors}>
        {row}
      </SwipeableRow>
    </View>
  );
};

const styles = StyleSheet.create({
  // flexShrink 0: the name gives way ("…"), never the tag (device feedback 2026-12-12).
  tag: {flexShrink: 0, marginLeft: SPACE.sm, paddingHorizontal: SPACE.sm, paddingVertical: 2, borderRadius: RADIUS.sm},
});
