import React from 'react';
import {StyleSheet, View} from 'react-native';
import {PrimaryText} from '../atoms/PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {SPACE, gs} from '../globalStyles';
import {RowTile, type RowProps} from './Row';

interface ItemContextProps extends Pick<RowProps, 'icon' | 'dynamicIcon' | 'tint' | 'tile'> {
  /** The thing the form acts on ("SBI", "Rent"): body 15, wraps. */
  title: string;
  /** Where it stands ("Checked 13 Nov"): meta 13, quiet, wraps. */
  status?: string;
  /** What a screen reader says; the name and the status by default. */
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * The thing a form acts on, as the form's first content row (design audit
 * 2026-12, P4-H8): Settle, Check balance, Update value, Confirm recurring.
 * It replaced the bar subtitle (bars have none) and the per-screen name
 * blocks. A 36 tile (Row's), the name at body 15, the status at meta 13, and
 * one accessible element. Never pressable: it names, it does not open.
 */
export const ItemContext: React.FC<ItemContextProps> = ({
  icon,
  dynamicIcon,
  tint,
  tile,
  title,
  status,
  accessibilityLabel,
  testID,
}) => {
  const colors = useThemeColors();
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? [title, status].filter(Boolean).join(', ')}
      testID={testID}
      style={styles.row}>
      <RowTile icon={icon} dynamicIcon={dynamicIcon} tint={tint} tile={tile} />
      <View style={[gs.flex1, styles.texts]}>
        <PrimaryText token="body">{title}</PrimaryText>
        {status ? (
          <View testID="item-context-status">
            <PrimaryText token="meta" color={colors.secondaryText}>
              {status}
            </PrimaryText>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', gap: SPACE.md, paddingVertical: SPACE.sm, marginBottom: SPACE.sm},
  texts: {gap: 2},
});
