import React, {useCallback, useState} from 'react';
import {StyleSheet, View, type LayoutChangeEvent} from 'react-native';

const STRIPE_WIDTH = 3;
const STRIPE_GAP = 5;
/** The slant, in degrees. */
const TURN = 20;
/** The least the band runs past the surface on every side (the budget meter's bills part always had 30). */
const MIN_BLEED = 30;

/**
 * A planned row's hatch (owner walk 2026-12-12, Coming up r2): the divider ink at this opacity on
 * the card. Low contrast; scripts/contrast-check.mjs reads these two lines to check every text
 * role on the darkest stripe.
 */
export const PLANNED_HATCH_INK = 'divider' as const;
export const PLANNED_HATCH_OPACITY = 0.6;
/**
 * A planned row with a colour of its own (its category's, a move's) draws the hatch in that colour at
 * this opacity (device feedback 2026-12-12). Faint enough for any colour, black and white included:
 * contrast-check proves ink and quiet text on the worst case in both themes.
 */
export const PLANNED_TINT_OPACITY = 0.15;

/**
 * How far the band must run past a `width` × `height` surface on every side so that, turned
 * about its centre, it still covers each corner. A wide row needs more than the meter's 30.
 * Exported for its geometry test.
 * @internal
 */
export const hatchBleed = (width: number, height: number): number => {
  const turn = (TURN * Math.PI) / 180;
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const along = (width / 2) * sin - (height / 2) * (1 - cos);
  const across = (height / 2) * sin - (width / 2) * (1 - cos);
  return Math.max(MIN_BLEED, Math.ceil(Math.max(along, across)) + 1);
};

interface HatchProps {
  /** The stripes' ink. */
  color: string;
  /** The whole band's opacity. */
  opacity: number;
  testID?: string;
}

/**
 * The one diagonal hatch: "striped = planned" (the budget meter's bills still due, a planned row on
 * Coming up and Home). It fills its parent, which clips it (overflow hidden). Plain views, as many
 * as the surface is wide, laid out once it is measured: no SVG, so a list of them scrolls cheaply.
 * Never touchable and never heard.
 */
export const Hatch = React.memo(({color, opacity, testID}: HatchProps) => {
  const [size, setSize] = useState({width: 0, height: 0});
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const {width, height} = event.nativeEvent.layout;
    setSize(old => (old.width === width && old.height === height ? old : {width, height}));
  }, []);
  const bleed = hatchBleed(size.width, size.height);
  const count = Math.ceil((size.width + 2 * bleed) / (STRIPE_WIDTH + STRIPE_GAP));
  return (
    <View
      testID={testID}
      style={StyleSheet.absoluteFill}
      onLayout={onLayout}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants">
      <View testID="hatch-stripes" style={[styles.band, {top: -bleed, bottom: -bleed, start: -bleed, opacity}]}>
        {Array.from({length: count}, (_, index) => (
          <View key={index} testID="hatch-stripe" style={[styles.stripe, {backgroundColor: color}]} />
        ))}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  band: {
    position: 'absolute',
    flexDirection: 'row',
    gap: STRIPE_GAP,
    transform: [{rotate: `${TURN}deg`}],
  },
  stripe: {width: STRIPE_WIDTH},
});
