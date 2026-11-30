import React from 'react';
import {View} from 'react-native';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {gs} from '../../../ui/globalStyles';

/** A day of the month as a row's tile: the date is what the eye looks for in a list of what is coming. */
export const DayTile: React.FC<{day: string}> = ({day}) => {
  const colors = useThemeColors();
  return (
    <View style={[gs.size36, gs.center, gs.rounded10, {backgroundColor: colors.iconContainer}]}>
      <PrimaryText size={14} weight="bold" variant="number" allowFontScaling={false}>
        {String(Number(day.slice(8, 10)))}
      </PrimaryText>
    </View>
  );
};
