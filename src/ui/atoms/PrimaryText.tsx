import {Text, TextStyle, StyleProp, type TextProps} from 'react-native';
import React, {ReactNode, useMemo, memo} from 'react';
import {useThemeColors} from '../hooks/useThemeColors';
import {FONTS, TITLE_FONT_CAP, TYPE, isTitleToken, type FontWeight, type TypeToken} from '../typeScale';

type FontVariant = 'text' | 'number';

/** The weight of text with no token and no weight (P4-C2: regular, flipped after the Phase 2 sweep). */
const UNTOKENED_WEIGHT: FontWeight = 'regular';
/** The size of text with no token and no size (deprecated: give a token). */
const UNTOKENED_SIZE = 14;

// The number variant used to point at an identical second font map. It now
// means one thing: tabular (fixed-width) digits, so amounts in a column line up
// and a counting value does not jiggle as its digits change.
const NUMBER_FONT_VARIANT: TextStyle['fontVariant'] = ['tabular-nums'];

/** Passed straight to the Text: screen-reader roles and labels (M28/M29), and the
 * font-scale cap one-line amounts need so large text cannot truncate a number (M30). */
type PassThroughProps = Pick<
  TextProps,
  | 'accessibilityRole'
  | 'accessibilityLabel'
  | 'accessibilityLiveRegion'
  | 'accessible'
  | 'nativeID'
  | 'maxFontSizeMultiplier'
  | 'adjustsFontSizeToFit'
>;

interface PrimaryTextProps extends PassThroughProps {
  children?: ReactNode;
  style?: StyleProp<TextStyle>;
  /**
   * A step of the type scale (ui/typeScale): sets the size, the line height
   * and, unless `weight` is given, the weight. Bar and screen titles stop
   * growing at TITLE_FONT_CAP unless `maxFontSizeMultiplier` is given.
   */
  token?: TypeToken;
  /** @deprecated A free size: give a `token`. Ignored when `token` is set. Kept for the listed exceptions. */
  size?: number;
  weight?: FontWeight;
  variant?: FontVariant;
  color?: string;
  numberOfLines?: number;
  ellipsizeMode?: 'head' | 'middle' | 'tail' | 'clip';
  selectable?: boolean;
  /** Leave undefined (RN default: true). Set false only for fixed-size chrome
   * whose box cannot grow with the OS font setting — e.g. avatar initials. */
  allowFontScaling?: boolean;
}

const PrimaryTextComponent: React.FC<PrimaryTextProps> = ({
  children,
  style,
  token,
  size,
  weight,
  variant = 'text',
  color,
  numberOfLines,
  ellipsizeMode,
  selectable = false,
  allowFontScaling,
  ...passThrough
}) => {
  const colors = useThemeColors();

  const resolvedEllipsizeMode = ellipsizeMode ?? (numberOfLines ? 'tail' : undefined);

  const step = token ? TYPE[token] : undefined;
  const fontSize = step ? step.fontSize : (size ?? UNTOKENED_SIZE);
  const lineHeight = step?.lineHeight;
  const resolvedWeight = weight ?? step?.weight ?? UNTOKENED_WEIGHT;
  const face = FONTS[resolvedWeight];
  const titleCap = token && isTitleToken(token) ? TITLE_FONT_CAP : undefined;

  const textStyle = useMemo<TextStyle>(
    () => ({
      fontSize,
      lineHeight,
      fontFamily: face,
      fontVariant: variant === 'number' ? NUMBER_FONT_VARIANT : undefined,
      includeFontPadding: false,
      color: color ?? colors.primaryText,
      flexShrink: numberOfLines ? 1 : undefined,
    }),
    [fontSize, lineHeight, face, variant, color, colors.primaryText, numberOfLines],
  );

  return (
    <Text
      style={[textStyle, style]}
      numberOfLines={numberOfLines}
      ellipsizeMode={resolvedEllipsizeMode}
      selectable={selectable}
      allowFontScaling={allowFontScaling}
      maxFontSizeMultiplier={titleCap}
      {...passThrough}>
      {children}
    </Text>
  );
};

export const PrimaryText = memo(PrimaryTextComponent);
