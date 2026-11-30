import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import type {ThemeColors} from '../hooks/useThemeColors';
import {gs} from '../globalStyles';

/** The two flows a new entry can be (round three, the thesis): money that went out, or came in. */
type EntryKind = 'spent' | 'in';

interface EntryKindSwitchProps {
  value: EntryKind;
  onChange: (next: EntryKind) => void;
  colors: ThemeColors;
}

/**
 * The top of Home's add form: Spent or Money in. Home's one plus adds every
 * flow of the month, so money in is entered here, not on the Money tab. It
 * opens on Spent, so adding an expense costs the taps it always did.
 */
export const EntryKindSwitch: React.FC<EntryKindSwitchProps> = ({value, onChange, colors}) => {
  const {t} = useTranslation();
  const kinds: ReadonlyArray<{key: EntryKind; label: string}> = [
    {key: 'spent', label: t('transaction.kindSpent')},
    {key: 'in', label: t('money.received')},
  ];
  // Two separate buttons, 8 apart (board a-add): the chosen one dark, the other quiet.
  return (
    <View accessibilityRole="tablist" style={[gs.row, gs.gap8, gs.mb15]}>
      {kinds.map(kind => {
        const selected = kind.key === value;
        return (
          <Pressable
            key={kind.key}
            onPress={() => {
              if (!selected) {
                onChange(kind.key);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{selected}}
            accessibilityLabel={kind.label}
            style={[
              gs.flex1,
              gs.center,
              gs.rounded12,
              styles.button,
              {backgroundColor: selected ? colors.primaryText : colors.secondaryAccent},
            ]}>
            <PrimaryText size={14} weight="medium" color={selected ? colors.buttonText : colors.secondaryText}>
              {kind.label}
            </PrimaryText>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  button: {height: 44},
});
