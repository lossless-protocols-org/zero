import React from 'react';
import {View} from 'react-native';
import {Row, rowCardGap} from '../../../ui/molecules/Row';
import {RowTagChip, type RowTag} from '../../../ui/molecules/AccountListRow';
import {SwipeableRow} from '../../../ui/atoms/SwipeableRow';
import {useRowActions} from '../../../ui/hooks/useRowActions';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import type {IconName} from '../../../ui/atoms/IconRegistry';

interface DueAction {
  label: string;
  icon: IconName;
  run: () => void;
}

interface DueCardProps {
  icon?: IconName;
  dynamicIcon?: string;
  tint?: string;
  title: string;
  subtitle: string;
  /** A figure, in the amount style. */
  amount?: string;
  /** Words in the figure's place ("Varies"). */
  value?: string;
  /** "Needs you": past due, or waiting for its amount. */
  tag?: RowTag;
  /** A tap. Left out: a tap opens the row's menu of its two actions. */
  onPress?: () => void;
  /** Swipe right (Paid, Enter amount, Add them). */
  primary: DueAction;
  /** Swipe left (Skip, Start from today); it never deletes. */
  secondary: DueAction;
  /** A full swipe right runs `primary` at once (Paid, H13). */
  primaryOnSwipe?: boolean;
  accessibilityLabel: string;
  rowKey: string;
}

/**
 * One coming-up occurrence, or one rule that waits for the user, as the app's
 * card Row, hatched as planned (owner walk 2026-12-12, Coming up r2): icon tile, title, one line,
 * the figure, and a "Needs you" tag as Debts draws it. Its two actions are
 * the swipes, the long-press menu and the screen reader's actions, and a tap
 * opens the right form or that same menu, so no action is swipe-only and
 * there are no buttons inside the card.
 */
export const DueCard: React.FC<DueCardProps> = ({
  icon,
  dynamicIcon,
  tint,
  title,
  subtitle,
  amount,
  value,
  tag,
  onPress,
  primary,
  secondary,
  primaryOnSwipe = false,
  accessibilityLabel,
  rowKey,
}) => {
  const colors = useThemeColors();
  const actions = {
    onEdit: primary.run,
    onDelete: secondary.run,
    editLabel: primary.label,
    deleteLabel: secondary.label,
    editIcon: primary.icon,
    deleteIcon: secondary.icon,
    deleteRemoves: false,
    menuTitle: title,
  };
  const {openMenu} = useRowActions(actions);
  return (
    <View style={rowCardGap}>
      <SwipeableRow
        {...actions}
        rowKey={rowKey}
        onPress={onPress ?? openMenu}
        editOnSwipe={primaryOnSwipe}
        accessibilityLabel={accessibilityLabel}
        colors={colors}>
        <Row
          container="card"
          appearance="planned"
          gapBelow={false}
          // F124: the tap is the SwipeableRow's, so a long press reaches its menu.
          accessible={false}
          icon={icon}
          dynamicIcon={dynamicIcon}
          tint={tint}
          title={title}
          titleAccessory={tag ? <RowTagChip tag={tag} /> : undefined}
          subtitle={subtitle}
          amount={amount}
          amountColor={colors.primaryText}
          value={value}
          chevron={false}
        />
      </SwipeableRow>
    </View>
  );
};
