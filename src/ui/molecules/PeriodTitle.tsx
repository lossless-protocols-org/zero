import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {Icon} from '../atoms/Icons';
import {IconButton} from '../atoms/IconButton';
import {PrimaryText} from '../atoms/PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {hexToRgba} from '../colorUtils';
import {SPACE} from '../globalStyles';
import {shownPeriodName} from '../periodTitleText';

/** The forward chevron with no next month: IconButton's own disabled dim, which it cannot take (see below). */
const UNAVAILABLE_ALPHA = 0.38;

interface PeriodTitleProps {
  /**
   * The month's words, as useMonthView's `month.title` gives them: `label` in
   * full ("October 2026", always the spoken name), `name` alone ("October"),
   * `shortLabel` ("Oct 2026"), and whether it is this year.
   */
  period: {label: string; name: string; shortLabel: string; isCurrentYear: boolean};
  /** screen: 24, a tab's title (Home); bar: 17, in content or a bar (Reports, Trends). */
  size: 'screen' | 'bar';
  /** Steps a month; left out, the title is static (the category list) and has no chevrons. */
  onShift?: (delta: -1 | 1) => void;
  canGoForward?: boolean;
  /** Makes the title open the month picker (▾). */
  onOpenPicker?: () => void;
  /** Words after the month, said with it ("so far" on Trends). */
  suffix?: string;
  testID?: string;
}

/**
 * ‹ October ▾ › (design audit 2026-12, D-E, P4-H7; B5 build spec §5): the
 * period as a title, one look on Home, Reports and Trends where there were
 * five. The chevrons step one month and the picker jumps; one review: "I have
 * to click many times just to get to another month." Took over
 * the old month navigator's internals.
 *
 * The month name alone this year, the short form ("Sep 2025") another year
 * or when the name is over 10 characters; the full label is always what a
 * screen reader says. One line, stopping at TITLE_FONT_CAP, so the chevrons
 * keep their room at every text size (F78, I-042: they used to leave above
 * the cap, and the month could then only be changed through the picker).
 */
const PeriodTitleView: React.FC<PeriodTitleProps> = ({
  period,
  size,
  onShift,
  canGoForward = false,
  onOpenPicker,
  suffix,
  testID,
}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const token = size === 'screen' ? 'screenTitle' : 'barTitle';
  const shown = shownPeriodName(period);
  const spoken = suffix ? [period.label, suffix].join(', ') : period.label;

  const words = (
    <>
      <PrimaryText token={token} numberOfLines={1} style={styles.shrink}>
        {shown}
      </PrimaryText>
      {suffix ? (
        <PrimaryText token={token} numberOfLines={1} color={colors.secondaryText} style={styles.shrink}>
          {suffix}
        </PrimaryText>
      ) : null}
    </>
  );

  const title = onOpenPicker ? (
    <Pressable
      onPress={onOpenPicker}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={t('sheets.pickMonthHint')}
      style={({pressed}) => [styles.title, styles.target, pressed ? styles.pressed : undefined]}>
      {words}
      <Icon name="chevron-down" size={size === 'screen' ? 20 : 16} color={colors.primaryText} />
    </Pressable>
  ) : (
    <View accessible accessibilityRole="header" accessibilityLabel={spoken} style={styles.title}>
      {words}
    </View>
  );

  if (!onShift) {
    return (
      <View testID={testID} style={styles.row}>
        {title}
      </View>
    );
  }
  return (
    <View testID={testID} style={[styles.row, size === 'screen' ? styles.hang : undefined]}>
      <IconButton icon="chevron-left" accessibilityLabel={t('home.previousMonth')} onPress={() => onShift(-1)} />
      {title}
      <IconButton
        icon="chevron-right"
        // Not `disabled`: a disabled touchable lets the tap fall through to the
        // title and open the picker, and on Android accessibilityState.disabled
        // makes the native view non-clickable, the same fall-through. A no-op
        // press swallows it; the label and the dim say there is no next month.
        onPress={canGoForward ? () => onShift(1) : () => undefined}
        accessibilityLabel={canGoForward ? t('home.nextMonth') : t('home.nextMonthUnavailable')}
        color={canGoForward ? undefined : hexToRgba(colors.primaryText, UNAVAILABLE_ALPHA)}
      />
    </View>
  );
};

export const PeriodTitle = React.memo(PeriodTitleView);

const styles = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', flexShrink: 1},
  // A tab's title starts on the screen's gutter, as the words under it do. The chevron's stroke is
  // 8 inside its 24 glyph, and the glyph 12 inside its 48 box: the box hangs 20 so the stroke is there.
  hang: {marginLeft: -20},
  title: {flexDirection: 'row', alignItems: 'center', gap: SPACE.xs, flexShrink: 1},
  target: {minHeight: 48},
  shrink: {flexShrink: 1},
  pressed: {opacity: 0.6},
});
