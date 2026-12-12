import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Icon} from './Icons';
import {FabCorner} from './FabCorner';
import type {ThemeColors} from '../hooks/useThemeColors';
import {gs, hitSlop, RADIUS} from '../globalStyles';
import {useAnySwipeOpen} from '../hooks/useSwipeOpen';
import {useUndo} from '../context/UndoContext';

/**
 * What a screen's add button adds. The button looks the same whatever it adds
 * (H17, owner ruling D-O): a solid ink fill with a white plus, 56 dp; the
 * spoken label says what it adds. `kind` stays so each screen says it.
 */
type AddKind = 'expense' | 'income' | 'person' | 'debt' | 'category' | 'account' | 'rule';

interface AddFabProps {
  kind: AddKind;
  onPress: () => void;
  /** Spoken name: what it adds ("Add money in"). */
  label: string;
  colors: ThemeColors;
  hidden?: boolean;
  /** The list is scrolling down (useFabScroll's `fabAway`): the button fades out of the way (X17). */
  scrolledAway?: boolean;
  /** A screen without the tab bar: clear the home indicator itself. */
  aboveSafeArea?: boolean;
}

/** The floating add button of a screen (bottom end corner). */
export const AddFab: React.FC<AddFabProps> = ({onPress, label, colors, hidden, scrolledAway, aboveSafeArea}) => {
  const insets = useSafeAreaInsets();
  // A row's revealed Delete can sit in this corner: the button steps aside while one is open (HOME-1).
  const rowOpen = useAnySwipeOpen();
  // The undo strip sits in this corner (R2): the button lifts above it while it shows (owner ruling C22).
  const {fabLift} = useUndo();
  const button = (
    <Pressable
      onPress={onPress}
      hitSlop={hitSlop}
      accessibilityLabel={label}
      accessibilityRole="button"
      style={({pressed}) => [gs.center, styles.fab, {backgroundColor: colors.primaryText, opacity: pressed ? 0.7 : 1}]}>
      <Icon name="plus" size={26} color={colors.onInk} strokeWidth={2.25} />
    </Pressable>
  );
  return (
    <FabCorner hidden={hidden || rowOpen} faded={scrolledAway}>
      <View style={{marginBottom: (aboveSafeArea ? Math.max(insets.bottom - 10, 0) + 5 : 0) + fabLift}}>{button}</View>
    </FabCorner>
  );
};

const styles = StyleSheet.create({
  fab: {width: 56, height: 56, borderRadius: RADIUS.md},
});
