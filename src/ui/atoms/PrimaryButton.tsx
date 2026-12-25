import {TouchableOpacity, View, ActivityIndicator, StyleSheet} from 'react-native';
import React, {useMemo} from 'react';
import {PrimaryText} from './PrimaryText';
import {Icon} from './Icons';
import type {ThemeColors} from '../hooks/useThemeColors';
import {gs, SPACE} from '../globalStyles';
import type {IconName} from './IconRegistry';
import type {TypeToken} from '../typeScale';

/**
 * `danger` is only for verbs that remove data (X7): fill `danger`, label
 * `onDanger`. `dangerText` is the quiet form of the same verb (no fill, label
 * `danger`), for Delete under a form's Save. `secondary` sits on `controlFill`
 * so it shows on a card (X5). A disabled filled button draws `disabledFill`
 * with an `onDisabled` label (X2).
 */
type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'dangerText';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_HEIGHTS: Record<ButtonSize, number> = {
  sm: 36,
  md: 48,
  lg: 56,
};

/** Button labels on the type scale (B5 §0): small and medium are `body`, large is `barTitle`. */
const LABEL_TOKENS: Record<ButtonSize, TypeToken> = {
  sm: 'body',
  md: 'body',
  lg: 'barTitle',
};

const ICON_SIZES: Record<ButtonSize, number> = {
  sm: 16,
  md: 20,
  lg: 24,
};

interface PrimaryButtonProps {
  onPress: () => void;
  colors: ThemeColors;
  buttonTitle: string;
  disabled?: boolean;
  loading?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconPosition?: 'left' | 'right';
  fullWidth?: boolean;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = React.memo(
  ({
    onPress,
    colors,
    buttonTitle,
    disabled = false,
    loading = false,
    variant = 'primary',
    size = 'md',
    icon,
    iconPosition = 'left',
    fullWidth = true,
  }) => {
    const isDisabled = disabled || loading;

    const buttonStyles = useMemo(() => {
      const height = BUTTON_HEIGHTS[size];

      let backgroundColor: string;
      let borderColor: string | undefined;
      let borderWidth = 0;

      switch (variant) {
        case 'secondary':
          backgroundColor = colors.controlFill;
          break;
        case 'outline':
          backgroundColor = 'transparent';
          borderColor = colors.primaryText;
          borderWidth = 2;
          break;
        case 'ghost':
        case 'dangerText':
          backgroundColor = 'transparent';
          break;
        case 'danger':
          backgroundColor = isDisabled ? colors.disabledFill : colors.danger;
          break;
        case 'primary':
        default:
          backgroundColor = isDisabled ? colors.disabledFill : colors.primaryText;
          break;
      }

      return {
        // A minimum, not a fixed height: large OS text must not clip the label (M30).
        minHeight: height,
        backgroundColor,
        borderColor,
        borderWidth,
        width: fullWidth ? ('100%' as const) : undefined,
        // Sides padded on every button: as wide as its label, or the box is the glyph (CU1);
        // full width, or a label wrapped at the largest text runs into the edge (F157).
        paddingHorizontal: SPACE.lg,
      };
    }, [variant, size, colors, isDisabled, fullWidth]);

    const textColor = useMemo(() => {
      switch (variant) {
        case 'secondary':
          return colors.primaryText;
        case 'outline':
        case 'ghost':
          return colors.primaryText;
        case 'dangerText':
          return colors.danger;
        case 'danger':
          return isDisabled ? colors.onDisabled : colors.onDanger;
        case 'primary':
        default:
          return isDisabled ? colors.onDisabled : colors.onInk;
      }
    }, [variant, colors, isDisabled]);

    const labelToken = LABEL_TOKENS[size];
    const iconSize = ICON_SIZES[size];

    const renderContent = () => {
      if (loading) {
        return <ActivityIndicator size="small" color={textColor} />;
      }

      const iconElement = icon ? <Icon name={icon} size={iconSize} color={textColor} /> : null;

      return (
        <View style={gs.rowCenter}>
          {icon && iconPosition === 'left' && <View style={gs.mr8}>{iconElement}</View>}
          <PrimaryText token={labelToken} weight="medium" color={textColor} style={styles.label}>
            {buttonTitle}
          </PrimaryText>
          {icon && iconPosition === 'right' && <View style={gs.ml8}>{iconElement}</View>}
        </View>
      );
    };

    return (
      <TouchableOpacity
        onPress={onPress}
        disabled={isDisabled}
        activeOpacity={0.7}
        accessibilityLabel={buttonTitle}
        accessibilityRole="button"
        accessibilityState={{disabled: isDisabled}}>
        <View style={[gs.rounded10, gs.center, buttonStyles]}>{renderContent()}</View>
      </TouchableOpacity>
    );
  },
);

const styles = StyleSheet.create({
  // A wrapped label stays inside the box and every line is centred (F157).
  label: {textAlign: 'center', flexShrink: 1},
});
