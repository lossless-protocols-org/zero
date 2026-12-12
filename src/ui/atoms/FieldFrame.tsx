import React, {memo, type ReactNode} from 'react';
import {Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';
import {PrimaryText} from './PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {RADIUS, SPACE} from '../globalStyles';

interface FieldFrameProps {
  /** Meta, secondaryText, 6 above the box. The inner input carries it as its name too (`fieldA11y`). */
  label?: string;
  /** Meta in the `error` colour, 4 below the box, announced politely; the border turns `error`. */
  error?: string;
  focused: boolean;
  /** Dims the whole field; the caller also makes its input not editable. */
  disabled?: boolean;
  /** A currency symbol, a search glyph. */
  leading?: ReactNode;
  /** A show/hide eye, a chevron. */
  trailing?: ReactNode;
  /** The TextInput, or a picker's value. */
  children: ReactNode;
  /** The whole box is one button (a date, a picker); without `onPress` it says it is disabled. */
  button?: {onPress?: () => void; accessibilityLabel: string};
  /** 56 tall, for a two-line picker value. */
  tall?: boolean;
  /** Outer additions (margins): the frame itself has none. */
  style?: StyleProp<ViewStyle>;
  /** The field; the box is `${testID}-box`. */
  testID?: string;
  /** The label's native id, so the input can point at it (`fieldA11y` labelId; Android TalkBack, F76). */
  labelId?: string;
}

/**
 * The one input look (design audit 2026-12, X9; B1 shared spec D). Every
 * text field, amount, date and picker is drawn in it, so they match: a 48
 * box, radius 12, a 1.5 border that keeps its width on focus (no layout
 * shift), coloured error → ink while focused → inputBorder at rest.
 */
export const FieldFrame: React.FC<FieldFrameProps> = memo(
  ({
    label,
    error,
    focused,
    disabled = false,
    leading,
    trailing,
    children,
    button,
    tall = false,
    style,
    testID,
    labelId,
  }) => {
    const colors = useThemeColors();
    const borderColor = error ? colors.error : focused ? colors.primaryText : colors.inputBorder;
    const box = [styles.box, tall ? styles.tall : undefined, {borderColor, backgroundColor: colors.secondaryAccent}];
    const content = (
      <>
        {leading}
        {children}
        {trailing}
      </>
    );
    return (
      <View style={[disabled ? styles.disabled : undefined, style]} testID={testID}>
        {label ? (
          // Kept findable as text (device flows wait on it); the input also carries it as its name.
          <PrimaryText token="meta" color={colors.secondaryText} style={styles.label} nativeID={labelId}>
            {label}
          </PrimaryText>
        ) : null}
        {button ? (
          <Pressable
            onPress={button.onPress}
            disabled={disabled || !button.onPress}
            accessibilityRole="button"
            accessibilityLabel={button.accessibilityLabel}
            accessibilityState={{disabled: disabled || !button.onPress}}
            android_ripple={{color: colors.controlFill}}
            testID={testID ? `${testID}-box` : undefined}
            style={({pressed}) => [box, pressed && Platform.OS === 'ios' ? styles.pressed : undefined]}>
            {content}
          </Pressable>
        ) : (
          <View style={box} testID={testID ? `${testID}-box` : undefined}>
            {content}
          </View>
        )}
        {error ? (
          <PrimaryText token="meta" color={colors.error} style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </PrimaryText>
        ) : null}
      </View>
    );
  },
);

FieldFrame.displayName = 'FieldFrame';

/**
 * The inner input's name and hint: the label, and the error when there is one (else `hint`).
 * `labelId` (the frame's label `nativeID`) links the visible label to the input: TalkBack reads
 * an EditText's text or hint, not its content description, so a filled field lost its name (F76).
 */
export const fieldA11y = ({
  label,
  error,
  hint,
  labelId,
}: {
  label: string | undefined;
  error?: string;
  hint?: string;
  labelId?: string;
}): {
  accessibilityLabel: string | undefined;
  accessibilityHint: string | undefined;
  accessibilityLabelledBy: string | undefined;
} => ({
  accessibilityLabel: label,
  accessibilityHint: error || hint || undefined,
  accessibilityLabelledBy: labelId,
});

const styles = StyleSheet.create({
  box: {
    minHeight: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    gap: SPACE.sm,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  tall: {minHeight: 56},
  label: {marginBottom: 6},
  error: {marginTop: SPACE.xs},
  disabled: {opacity: 0.6},
  pressed: {opacity: 0.6},
});
