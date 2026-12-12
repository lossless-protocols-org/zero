import React from 'react';
import {Platform, StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {useLargeText} from '../hooks/useLargeText';
import {MIN_TOUCH, RADIUS, SPACE} from '../globalStyles';

interface SegmentedOption<K> {
  key: K;
  /** What is drawn ("6M"). */
  label: string;
  /** What a screen reader says, when the label is short for it ("6 months"). */
  spoken?: string;
  /** Shown after the label ("Expense 16") and said with it. */
  count?: number;
}

interface SegmentedControlProps<K> {
  options: readonly SegmentedOption<K>[];
  value: K;
  onChange: (key: K) => void;
  /** tabs: one part of a screen at a time (a tab list); radio: one value of a form (a radio group). */
  semantics?: 'tabs' | 'radio';
  /** fill: the choices share the row; content: each as wide as its label (a chart card's corner). */
  width?: 'fill' | 'content';
  /** Only the chosen one stands; the others are locked (a debt settled with an account that cannot change). */
  disabled?: boolean;
  /**
   * fill only: at large text the choices stack (F78). False where the control sits in a bar of fixed
   * height (the form bar's kind switch), which a stack would overflow.
   */
  stackAtLargeText?: boolean;
}

/**
 * F100 (manual-2026-12, I-026): React Native gives `tab` no UIKit trait, so
 * VoiceOver met each tab as an untyped element. On iOS the row is a tab bar
 * (its trait makes VoiceOver say "tab, 1 of 2") of buttons with their selected
 * state; TalkBack keeps its tab list of tabs.
 */
const tabRoles = () =>
  Platform.OS === 'ios' ? ({list: 'tabbar', option: 'button'} as const) : ({list: 'tablist', option: 'tab'} as const);

/**
 * Two or three choices side by side (design audit 2026-12, X12): the chosen
 * one in ink with an `onInk` label, the others on `controlFill`. It replaced
 * SegmentedTabs, Segments, EntryKindSwitch and TrendRangeSwitch, which drew
 * this four ways. Many choices are ChoiceChips; a list of them is RadioRows.
 */
export const SegmentedControl = <K extends string | number>({
  options,
  value,
  onChange,
  semantics = 'radio',
  width = 'fill',
  disabled = false,
  stackAtLargeText = true,
}: SegmentedControlProps<K>) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const tabs = semantics === 'tabs';
  const content = width === 'content';
  // F78 (I-042): at large text a word did not fit its share of the row and split ("Trend" / "s").
  // The text is never shrunk: the choices stack, each the full width. A corner control keeps its row.
  const stacked = useLargeText() && !content && stackAtLargeText;
  const roles = tabRoles();
  return (
    <View accessibilityRole={tabs ? roles.list : 'radiogroup'} style={[styles.row, stacked && styles.stack]}>
      {options.map(option => {
        const selected = option.key === value;
        const locked = disabled && !selected;
        const spoken = option.spoken ?? option.label;
        const ink = selected ? colors.onInk : colors.secondaryText;
        const fill = {backgroundColor: selected ? colors.primaryText : colors.controlFill};
        const label = (
          <>
            <PrimaryText token="meta" weight={selected ? 'semibold' : 'medium'} color={ink}>
              {option.label}
            </PrimaryText>
            {option.count === undefined ? null : (
              <PrimaryText token="meta" weight={selected ? 'semibold' : 'medium'} variant="number" color={ink}>
                {option.count}
              </PrimaryText>
            )}
          </>
        );
        return (
          <TouchableOpacity
            key={String(option.key)}
            onPress={() => {
              if (!selected) {
                onChange(option.key);
              }
            }}
            disabled={locked ? true : undefined}
            activeOpacity={0.6}
            accessibilityRole={tabs ? roles.option : 'radio'}
            accessibilityState={{...(tabs ? {selected} : {checked: selected}), ...(locked ? {disabled: true} : null)}}
            accessibilityLabel={
              option.count === undefined ? spoken : t('common.fieldValue', {field: spoken, value: option.count})
            }
            style={
              content
                ? [styles.box, locked && styles.locked]
                : [styles.segment, !stacked && styles.fill, locked && styles.locked, fill]
            }>
            {content ? (
              <View testID={`segment-pill-${String(option.key)}`} style={[styles.segment, styles.pill, fill]}>
                {label}
              </View>
            ) : (
              label
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {flexDirection: 'row', gap: SPACE.sm},
  // F77 (manual-2026-12): the box is the target, 48 tall; a slop never counted to TalkBack or uiautomator.
  segment: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: SPACE.md,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fill: {flex: 1},
  stack: {flexDirection: 'column'},
  // T3 (design audit 2026-12): in a chart card's corner the touch box is the control, 48 × 48 (F77),
  // with a 32 pill drawn in it.
  box: {minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, alignItems: 'center', justifyContent: 'center'},
  pill: {minHeight: 32, alignSelf: 'stretch'},
  locked: {opacity: 0.35},
});
