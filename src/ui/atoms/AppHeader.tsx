import {TouchableOpacity, View} from 'react-native';
import React, {ReactNode} from 'react';
import {Icon} from './Icons';
import {PrimaryText} from './PrimaryText';
import type {ThemeColors} from '../hooks/useThemeColors';
import {gs, hitSlop} from '../globalStyles';
import {useTranslation} from 'react-i18next';

interface AppHeaderProps {
  onPress: () => void;
  text: string;
  colors: ThemeColors;
  subtitle?: string;
  iconSize?: number;
  rightAction?: ReactNode;
}

export const AppHeader: React.FC<AppHeaderProps> = React.memo(
  ({onPress, colors, text, subtitle, iconSize = 24, rightAction}) => {
    const {t} = useTranslation();
    // As drawn on the canvas (2026-11-21): with nothing on the right the title is centred, 15 dp,
    // and a spacer as wide as the back arrow keeps it on the screen's middle; with an action it starts at the left.
    const centred = !rightAction;
    return (
      <View style={[gs.row, gs.itemsCenter, gs.justifyBetween]}>
        <View style={[gs.row, gs.itemsCenter, gs.flex1]}>
          <TouchableOpacity
            onPress={onPress}
            style={gs.mr10}
            hitSlop={hitSlop}
            accessibilityLabel={t('common.goBack')}
            accessibilityRole="button">
            <Icon name="arrow-left" size={iconSize} color={colors.primaryText} />
          </TouchableOpacity>
          <View style={gs.flex1}>
            <PrimaryText
              size={centred ? 15 : 14}
              numberOfLines={1}
              ellipsizeMode="tail"
              accessibilityRole="header"
              style={centred ? gs.textCenter : undefined}>
              {text}
            </PrimaryText>
            {subtitle && (
              <PrimaryText
                size={12}
                color={colors.secondaryText}
                numberOfLines={1}
                ellipsizeMode="tail"
                style={centred ? gs.textCenter : undefined}>
                {subtitle}
              </PrimaryText>
            )}
          </View>
          {centred ? <View style={[gs.ml10, {width: iconSize}]} /> : null}
        </View>
        {rightAction && <View style={gs.ml10}>{rightAction}</View>}
      </View>
    );
  },
);
