import React, {memo} from 'react';
import {StyleSheet, View, type AccessibilityActionEvent} from 'react-native';
import {PrimaryText} from './PrimaryText';
import {IconButton} from './IconButton';
import {useThemeColors} from '../hooks/useThemeColors';
import {SPACE} from '../globalStyles';

interface StepperProps {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /**
   * What the count means ("Every 2 months"), said once as the group's value. Not its label as well:
   * Android joins label and value into one description, so the words were read twice (F135).
   */
  label: string;
  /** The buttons' names, with the unit ("Fewer months", "More months"). */
  fewerLabel: string;
  moreLabel: string;
}

const ACTIONS = [
  {name: 'increment' as const, label: 'increment'},
  {name: 'decrement' as const, label: 'decrement'},
];

/**
 * A whole count with Fewer and More (CU1, design audit 2026-12): two 48 × 48
 * IconButtons with the count between. To a screen reader it is one
 * adjustable control with its value and bounds; swiping up or down steps it.
 * A button that would pass a bound is disabled and drawn so.
 */
export const Stepper: React.FC<StepperProps> = memo(({value, min, max, onChange, label, fewerLabel, moreLabel}) => {
  const colors = useThemeColors();
  const canFewer = value > min;
  const canMore = value < max;
  const onAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'increment' && canMore) {
      onChange(value + 1);
    } else if (event.nativeEvent.actionName === 'decrement' && canFewer) {
      onChange(value - 1);
    }
  };
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityValue={{min, max, now: value, text: label}}
      accessibilityActions={ACTIONS}
      onAccessibilityAction={onAction}
      style={styles.row}>
      <IconButton
        icon="minus"
        onPress={() => onChange(value - 1)}
        disabled={!canFewer}
        color={canFewer ? colors.primaryText : colors.onDisabled}
        accessibilityLabel={fewerLabel}
      />
      <PrimaryText token="body" weight="semibold" variant="number" style={styles.count}>
        {String(value)}
      </PrimaryText>
      <IconButton
        icon="plus"
        onPress={() => onChange(value + 1)}
        disabled={!canMore}
        color={canMore ? colors.primaryText : colors.onDisabled}
        accessibilityLabel={moreLabel}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', gap: SPACE.xs},
  count: {minWidth: 24, textAlign: 'center'},
});
