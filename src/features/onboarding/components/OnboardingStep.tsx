import React, {useEffect, useState, type ReactNode} from 'react';
import {Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../ui/atoms/FormScroll';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {IconButton} from '../../../ui/atoms/IconButton';
import {backIcon} from '../../../ui/molecules/AppBar';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {SPACE} from '../../../ui/globalStyles';
import {TITLE_FONT_CAP, TYPE} from '../../../ui/typeScale';

/** The control row's height, drawn on every step so a title never moves when the row is empty. */
const TOP_ROW = 48;
/** A 48 box around a 24 glyph hangs this far into the 16 gutter, as on the AppBar. */
const BOX_HANG = -SPACE.md;
/**
 * The subtitle stops growing where the capped title stops (F05): at the largest text sizes the
 * body-size line grew past the title it sits under and ran under Continue.
 */
const SUBTITLE_FONT_CAP = (TYPE.screenTitle.fontSize * TITLE_FONT_CAP) / TYPE.body.fontSize;

/**
 * The keyboard's height on Android, which draws edge to edge (the keyboard covers the window), for a
 * step whose body scrolls itself; 0 elsewhere. iOS lifts the frame with KeyboardAvoidingView.
 * FormScroll does the same for the steps it frames.
 */
const useAndroidKeyboardHeight = (enabled: boolean): number => {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') {
      return undefined;
    }
    const show = Keyboard.addListener('keyboardDidShow', e => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [enabled]);
  return height;
};

interface OnboardingStepProps {
  /** The step's question, at `screenTitle` (a string, or text with a coloured word). */
  title: ReactNode;
  subtitle?: string;
  /** Every step after Welcome: the 48 back control at the start of the top row (O9). */
  onBack?: () => void;
  /** A control of the step's own at the end of the top row (Skip). */
  topEnd?: ReactNode;
  /** The step's button(s), pinned under the body and above the keyboard. */
  footer: ReactNode;
  /**
   * False when the body scrolls by itself (the currency grid, the category
   * chips): it then fills the room between the subtitle and the footer.
   */
  scroll?: boolean;
  /**
   * A block of the body that stays in sight while a field has the keyboard (FormScroll's
   * `keepInSight`): a button under a field, where the footer is another button. Scrolling steps only.
   */
  keepInSight?: React.RefObject<React.ComponentRef<typeof View> | null>;
  children?: ReactNode;
}

/**
 * One layout for every onboarding step (design audit 2026-12, O7 + O9): a
 * fixed 48 control row under the safe area, the title a fixed 24 under it at
 * `screenTitle` 24/30, the subtitle, the body, and the footer button. The
 * steps used percentage tops (`pt15p`, `pt10p`, `mt5p`), which RN resolves
 * against the width, so each step's title sat at a different height.
 */
export const OnboardingStep: React.FC<OnboardingStepProps> = ({
  title,
  subtitle,
  onBack,
  topEnd,
  footer,
  scroll = true,
  keepInSight,
  children,
}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const keyboard = useAndroidKeyboardHeight(!scroll);
  const frameLift = Platform.OS === 'android' ? keyboard : 0;

  // Above the scroll on every step: in a ScrollView the box's 12 hang passed the scroll's edge
  // and Android clipped it to 36 wide (device pass 2026-12-05). Here it hangs in the screen's padding.
  const topRow = (
    <View testID="onboarding-top-row" style={styles.topRow}>
      {onBack ? (
        <View style={styles.hangStart}>
          <IconButton icon={backIcon()} accessibilityLabel={t('common.goBack')} onPress={onBack} />
        </View>
      ) : null}
      <View style={styles.fill} />
      {topEnd}
    </View>
  );
  const head = (
    <>
      <PrimaryText token="screenTitle" weight="bold" accessibilityRole="header" style={styles.title}>
        {title}
      </PrimaryText>
      {subtitle ? (
        <PrimaryText
          token="body"
          color={colors.secondaryText}
          style={styles.subtitle}
          maxFontSizeMultiplier={SUBTITLE_FONT_CAP}>
          {subtitle}
        </PrimaryText>
      ) : null}
    </>
  );

  if (scroll) {
    return (
      <PrimaryView colors={colors}>
        {topRow}
        <FormScroll footer={footer} keepInSight={keepInSight}>
          {head}
          <View style={styles.body}>{children}</View>
        </FormScroll>
      </PrimaryView>
    );
  }
  return (
    <PrimaryView colors={colors}>
      {topRow}
      {head}
      {/* F09: the footer rides above the keyboard here too, as FormScroll's pinned footer does. */}
      <KeyboardAvoidingView
        testID="form-frame"
        style={[styles.fill, {paddingBottom: frameLift}]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        enabled={Platform.OS === 'ios'}>
        <View style={[styles.body, styles.fill]}>{children}</View>
        <View style={styles.footer}>{footer}</View>
      </KeyboardAvoidingView>
    </PrimaryView>
  );
};

const styles = StyleSheet.create({
  // A floor, not a height: at the largest text sizes a control (Skip) is taller than 48 and was clipped (F05).
  topRow: {minHeight: TOP_ROW, flexDirection: 'row', alignItems: 'center'},
  hangStart: {marginStart: BOX_HANG},
  fill: {flex: 1},
  title: {marginTop: SPACE.xl},
  subtitle: {marginTop: SPACE.sm},
  body: {marginTop: SPACE.xl, flexGrow: 1},
  footer: {paddingTop: SPACE.sm},
});
