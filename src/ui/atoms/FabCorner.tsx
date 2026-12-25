import React, {useEffect, useRef} from 'react';
import {Animated, I18nManager, StyleSheet} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

/** How long the button takes to fade out or back (X17). */
const FADE_MS = 150;

interface FabCornerProps {
  children: React.ReactNode;
  /** Gone (display none): a row's swipe actions or the undo strip are in this corner. */
  hidden?: boolean;
  /**
   * Faded out while the list scrolls down (X17), so it does not sit on the
   * amounts. Still in the accessibility tree; useFabScroll never fades it
   * while a screen reader is on.
   */
  faded?: boolean;
}

/**
 * The bottom-end corner a screen's floating button sits in, 15 dp in from
 * the safe area (2.8): in landscape the navigation bar is on a side, and the
 * button used to sit under it with Back drawn over it (Moto g84).
 */
export const FabCorner: React.FC<FabCornerProps> = ({children, hidden = false, faded = false}) => {
  const insets = useSafeAreaInsets();
  const edge = 15 + (I18nManager.isRTL ? insets.left : insets.right);
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(opacity, {toValue: faded ? 0 : 1, duration: FADE_MS, useNativeDriver: true}).start();
  }, [faded, opacity]);
  return (
    <Animated.View
      testID="fab-corner"
      pointerEvents={faded ? 'none' : 'auto'}
      style={[styles.corner, {end: edge, opacity}, hidden && styles.hidden]}>
      {children}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  corner: {position: 'absolute', bottom: 15, zIndex: 1},
  hidden: {display: 'none'},
});
