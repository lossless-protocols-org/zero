import React from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {SegmentedControl} from './SegmentedControl';
import {gs} from '../globalStyles';

export type EntryKind = 'spent' | 'in';

interface EntryKindSwitchProps {
  value: EntryKind;
  /** Called only for the other side: pressing the side shown does nothing. */
  onChange: (next: EntryKind) => void;
}

/**
 * The add form's Spent / Money in switch (owner walk 2026-12-12): the first
 * row of the body, under the standard bar, never in it. It swaps the form in
 * place, so it is drawn as tabs.
 */
export const EntryKindSwitch: React.FC<EntryKindSwitchProps> = ({value, onChange}) => {
  const {t} = useTranslation();
  return (
    <View style={gs.mb15}>
      <SegmentedControl
        semantics="tabs"
        options={[
          {key: 'spent', label: t('transaction.kindSpent')},
          {key: 'in', label: t('money.received')},
        ]}
        value={value}
        onChange={next => {
          if (next !== value) {
            onChange(next);
          }
        }}
      />
    </View>
  );
};
