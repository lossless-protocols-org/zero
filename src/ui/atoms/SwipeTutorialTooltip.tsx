import React from 'react';
import {StyleSheet, View} from 'react-native';
import {TouchableOpacity} from 'react-native-gesture-handler';
import {useTranslation} from 'react-i18next';
import Animated, {FadeIn, FadeOut} from 'react-native-reanimated';
import {useThemeColors} from '../hooks/useThemeColors';
import {PrimaryText} from './PrimaryText';
import {Icon} from './Icons';
import {gs} from '../globalStyles';

interface SwipeTutorialTooltipProps {
  onDismiss: () => void;
}

const SwipeTutorialTooltipComponent: React.FC<SwipeTutorialTooltipProps> = ({onDismiss}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();

  return (
    <Animated.View
      entering={FadeIn.duration(300)}
      exiting={FadeOut.duration(200)}
      testID="swipe-tutorial"
      // H9: a quiet tip, as the others are: no green card louder than the month above it.
      style={[
        gs.mx16,
        gs.mb10,
        gs.rounded12,
        gs.p14,
        gs.rowBetweenCenter,
        styles.outline,
        {backgroundColor: colors.containerColor, borderColor: colors.inputBorder},
      ]}>
      <View style={[gs.rowCenter, gs.flex1, gs.mr10]}>
        <Icon name="arrow-left-right" size={16} color={colors.primaryText} />
        <PrimaryText token="meta" weight="medium" color={colors.primaryText} style={gs.ml8}>
          {t('tutorial.swipeHint')}
        </PrimaryText>
      </View>
      <TouchableOpacity
        onPress={onDismiss}
        activeOpacity={0.7}
        accessibilityRole="button"
        // F77 (I-009): the box itself is the 48 target (a slop is not measured), the words centred in it.
        style={[gs.px12, gs.minTouchBox]}>
        <PrimaryText token="meta" weight="semibold" color={colors.primaryText}>
          {t('tutorial.gotIt')}
        </PrimaryText>
      </TouchableOpacity>
    </Animated.View>
  );
};

export const SwipeTutorialTooltip = React.memo(SwipeTutorialTooltipComponent);

const styles = StyleSheet.create({
  outline: {borderWidth: 1},
});
