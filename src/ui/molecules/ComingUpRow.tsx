import React from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {Amount} from '../atoms/Amount';
import {Icon} from '../atoms/Icons';
import {SwipeableRow} from '../atoms/SwipeableRow';
import {useThemeColors} from '../hooks/useThemeColors';
import {gs} from '../globalStyles';

interface ComingUpRowProps {
  title: string;
  /** "Subscriptions · tomorrow · Jupiter". */
  detail: string;
  /** The amount as shown ("₹199", "Varies"). */
  amount: string;
  /** The category's icon and colour (a move has none). */
  icon: string;
  iconColor: string;
  onPress: () => void;
  /** Swipe right: Paid. Absent: the row does not swipe (a varying amount, or not the rule's next). */
  onPaid?: () => void;
  /** Swipe left: Skip. */
  onSkip?: () => void;
  openSwipeableRef?: React.RefObject<{close: () => void} | null>;
}

/**
 * A plan on Home (board a-home, thesis P6): an occurrence of a recurring
 * entry still to come, drawn dashed because it has not happened and is in
 * no total. Swipe right marks it paid, left skips it (board a-swipe).
 */
export const ComingUpRow: React.FC<ComingUpRowProps> = React.memo(
  ({title, detail, amount, icon, iconColor, onPress, onPaid, onSkip, openSwipeableRef}) => {
    const {t} = useTranslation();
    const colors = useThemeColors();
    const label = t('home.comingUpA11y', {title, detail, amount});
    const card = (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[
          gs.rounded12,
          gs.rowCenter,
          styles.card,
          {backgroundColor: colors.primaryBackground, borderColor: colors.inputBorder},
        ]}>
        <View style={[gs.size36, gs.center, gs.rounded10, gs.mr10, {backgroundColor: colors.iconContainer}]}>
          <Icon dynamicName={icon || 'repeat'} size={18} color={iconColor || colors.secondaryText} />
        </View>
        <View style={[gs.flex1, gs.gap2]}>
          <View style={[gs.rowCenter, gs.gap6]}>
            <PrimaryText weight="medium" numberOfLines={1} style={gs.flexShrink}>
              {title}
            </PrimaryText>
            <Icon name="repeat" size={12} color={colors.secondaryText} />
          </View>
          <PrimaryText size={11} color={colors.secondaryText} numberOfLines={1}>
            {detail}
          </PrimaryText>
        </View>
        <Amount style={gs.ml10}>{amount}</Amount>
      </TouchableOpacity>
    );
    return (
      <View style={gs.mb5}>
        {onPaid || onSkip ? (
          <SwipeableRow
            onEdit={onPaid}
            onDelete={onSkip}
            editLabel={t('recurring.paid')}
            deleteLabel={t('recurring.skip')}
            editIcon="check"
            deleteIcon="x"
            menuTitle={title}
            accessibilityLabel={label}
            colors={colors}
            openSwipeableRef={openSwipeableRef}>
            {card}
          </SwipeableRow>
        ) : (
          card
        )}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  // 56 dp like a row of the list, with a dashed edge: a plan, not an entry.
  card: {minHeight: 56, paddingVertical: 10, paddingHorizontal: 13, borderWidth: 1.5, borderStyle: 'dashed'},
});
