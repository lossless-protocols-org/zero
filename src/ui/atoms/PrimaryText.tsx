import {Text, TextStyle, StyleProp, useWindowDimensions, type LayoutChangeEvent, type TextProps} from 'react-native';
import React, {ReactNode, useCallback, useMemo, useState, memo} from 'react';
import {useThemeColors} from '../hooks/useThemeColors';
import {FONTS, TITLE_FONT_CAP, TYPE, isTitleToken, type FontWeight, type TypeToken} from '../typeScale';
import {WORD_FIT_FROM, fitMultiplier, longestWordLength, plainText, wordWidth} from '../wordFit';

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
  maxFontSizeMultiplier,
  ...passThrough
}) => {
  const colors = useThemeColors();
  const {fontScale, width: windowWidth} = useWindowDimensions();

  const resolvedEllipsizeMode = ellipsizeMode ?? (numberOfLines ? 'tail' : undefined);

  const step = token ? TYPE[token] : undefined;
  const fontSize = step ? step.fontSize : (size ?? UNTOKENED_SIZE);
  const lineHeight = step?.lineHeight;
  const resolvedWeight = weight ?? step?.weight ?? UNTOKENED_WEIGHT;
  const face = FONTS[resolvedWeight];
  const titleCap = token && isTitleToken(token) ? TITLE_FONT_CAP : undefined;
  // 0 is "no cap", as React Native reads it.
  const ownCap = maxFontSizeMultiplier ?? titleCap;
  const scale = allowFontScaling === false ? 1 : ownCap ? Math.min(fontScale, ownCap) : fontScale;

  // E-11: from 1.3x a word can be wider than its line, and the line then breaks inside it
  // ("Transport|ation"). A text laid out narrower than its longest word stops growing where
  // that word fits (never under the size the app sets). A text cut to a line count ends in
  // "…" instead and is left alone. Reset whenever the text, its size or the window changes.
  // Below 1.3x nothing is measured: every text on every screen renders through here.
  const text = numberOfLines || scale < WORD_FIT_FROM ? null : plainText(children);
  const longest = text === null ? 0 : longestWordLength(text);
  const watches = longest > 1;
  const fitKey = `${fontScale}|${windowWidth}|${fontSize}|${text ?? ''}`;
  const [fit, setFit] = useState<{key: string; cap: number} | null>(null);
  const wordCap = watches && fit?.key === fitKey && fit.cap < scale ? fit.cap : undefined;
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const width = event.nativeEvent.layout.width;
      const drawn = Math.min(scale, wordCap ?? scale);
      // 1 pt of slack: the platform rounds the width it reports.
      if (width > 0 && wordWidth(longest, fontSize, drawn) > width + 1) {
        setFit({key: fitKey, cap: fitMultiplier(longest, fontSize, width)});
      }
    },
    [scale, wordCap, longest, fontSize, fitKey],
  );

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
      maxFontSizeMultiplier={wordCap ?? ownCap}
      onLayout={watches ? onLayout : undefined}
      {...passThrough}>
      {children}
    </Text>
  );
};

export const PrimaryText = memo(PrimaryTextComponent);
