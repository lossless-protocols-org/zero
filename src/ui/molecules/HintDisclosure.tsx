import React, {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {IconButton} from '../atoms/IconButton';
import {PrimaryText} from '../atoms/PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {useHintSeen} from '../hooks/useHintSeen';
import {MIN_TOUCH, RADIUS, SPACE, gs} from '../globalStyles';

/** The views a hint is shown in full before it folds. */
const FULL_VIEWS = 3;

type HintDisclosureProps = {
  /** The hint's stable storage name (its i18n key reads well: "transaction.moneyInHint"). */
  id: string;
  /** The whole hint: meta 13, quiet. */
  text: string;
  /** Render only in the state the hint describes (a let-go note only when letting go). Not shown, not counted. */
  showFor?: boolean;
  testID?: string;
} & (
  | {
      /** teach (default): full for 3 views, then an (i) that opens it again. */
      mode?: 'teach';
      /** The (i)'s spoken name ("Not new money?"); the text itself by default. */
      short?: string;
    }
  | {
      /** required: full for 3 views, then a permanent chip with `short` that opens it again (D-I chip). */
      mode: 'required';
      /** The chip's words ("Plans · not in any total"): a whole key, never built from parts. */
      short: string;
    }
);

/**
 * Explanatory text that teaches and then steps aside (design audit 2026-12,
 * P5-T5; B5 build spec §6). Always-on sentences on 23 screens were read
 * once and then only took room. Full for the first 3 views of its screen
 * (useHintSeen counts focuses), then an (i) in a 48 box, or for a line the
 * screen must keep saying a chip with its short words. Tapping either opens
 * the text, announced as it appears; folded, the text is the control's hint,
 * so a screen reader always has it.
 */
export const HintDisclosure: React.FC<HintDisclosureProps> = props => {
  const {id, text, showFor = true, testID} = props;
  const colors = useThemeColors();
  const view = useHintSeen(id, showFor);
  const [open, setOpen] = useState(false);

  if (!showFor) {
    return null;
  }
  if (view <= FULL_VIEWS) {
    return (
      <View testID={testID}>
        <PrimaryText token="meta" color={colors.secondaryText}>
          {text}
        </PrimaryText>
      </View>
    );
  }

  const toggle = () => setOpen(was => !was);
  const opened = open ? (
    <PrimaryText token="meta" color={colors.secondaryText} accessibilityLiveRegion="polite">
      {text}
    </PrimaryText>
  ) : null;

  if (props.mode === 'required') {
    return (
      <View testID={testID}>
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={props.short}
          accessibilityHint={text}
          style={styles.chipTarget}>
          <View style={[styles.chip, {borderColor: colors.inputBorder}]}>
            <PrimaryText token="meta" color={colors.secondaryText}>
              {props.short}
            </PrimaryText>
          </View>
        </Pressable>
        {opened}
      </View>
    );
  }

  return (
    <View testID={testID}>
      <View style={[gs.minTouchBox, styles.info]}>
        <IconButton
          icon="info"
          color={colors.secondaryText}
          accessibilityLabel={props.short ?? text}
          // With no short name the label is already the text.
          accessibilityHint={props.short ? text : undefined}
          onPress={toggle}
        />
      </View>
      {opened}
    </View>
  );
};

const styles = StyleSheet.create({
  // F77: the whole 48 box stays inside the hint. It used to hang 12 into the gutter to line the
  // glyph up with the text, and Android does not hit-test a child outside its parent: 36 of it took taps.
  info: {alignSelf: 'flex-start'},
  chipTarget: {minHeight: MIN_TOUCH, justifyContent: 'center', alignSelf: 'flex-start'},
  chip: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.xs,
  },
});
