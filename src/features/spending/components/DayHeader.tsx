import React, {memo} from 'react';
import type {ThemeColors} from '../../../ui/hooks/useThemeColors';
import {SectionHeader} from '../../../ui/molecules/SectionHeader';
import {gs} from '../../../ui/globalStyles';

/**
 * A day's header in a spending list: its label and the day's net spending,
 * formatted by the list (useFormatSpend), so a header subscribes to nothing.
 */
export const DayHeader: React.FC<{
  label: string;
  /** The day's net spending, formatted ("₹420", or "₹62 back"). */
  spend: string;
  /** Refunds outweighed the day's spending: coloured as money back. */
  isBack: boolean;
  colors: ThemeColors;
  edgeToEdge: boolean;
  /** Said in words where the figures read badly ("Today, spent ₹52, money in ₹2", H16). */
  accessibilityLabel?: string;
  /** The day, `YYYY-MM-DD`: what `onPress` is called with. */
  date?: string;
  /** The header opens its day (owner ruling C25). */
  onPress?: (date: string) => void;
}> = memo(({label, spend, isBack, colors, edgeToEdge, accessibilityLabel, date, onPress}) => (
  // A day whose refunds outweigh its spending reads as money back, not a minus sign.
  <SectionHeader
    title={label}
    trailing={spend}
    trailingColor={isBack ? colors.positive : colors.primaryText}
    style={edgeToEdge ? gs.px16 : undefined}
    accessibilityLabel={accessibilityLabel}
    onPress={onPress && date ? () => onPress(date) : undefined}
  />
));
