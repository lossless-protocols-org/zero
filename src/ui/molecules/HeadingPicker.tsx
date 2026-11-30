import React, {useState} from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {CustomInput} from '../atoms/CustomInput';
import {Icon} from '../atoms/Icons';
import {useThemeColors} from '../hooks/useThemeColors';
import {ACCOUNT_KIND_MAX, accountKindKey} from '../../domain/accounts';
import {gs} from '../globalStyles';

/** One heading offered: its key (accountKindKey) and its word as shown. */
export interface HeadingChoice {
  key: string;
  label: string;
}

/**
 * "List under" (boards a-add-account, a-add-owed): the owner's headings as
 * chips, then "New", which opens a field for a word of their own. A word
 * that is not among the chips shows in that field. Used by the account form
 * and the person form; a heading changes no number but its own subtotal (R20).
 */
export const HeadingPicker: React.FC<{
  headings: readonly HeadingChoice[];
  heading: string;
  onChange: (heading: string) => void;
}> = ({headings, heading, onChange}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const [typingHeading, setTypingHeading] = useState(false);
  const headingKey = accountKindKey(heading);
  // A heading of the owner's own that is not among the chips is shown in the field it was typed in.
  const ownWord = heading.trim() !== '' && !headings.some(choice => choice.key === headingKey);
  const typing = typingHeading || ownWord;

  return (
    <>
      <PrimaryText size={12} color={colors.secondaryText} style={[gs.mt15, gs.mb6]}>
        {t('accounts.listUnder')}
      </PrimaryText>
      <View style={[gs.row, gs.wrap, gs.gap8]}>
        {headings.map(choice => {
          const selected = !typing && choice.key === headingKey;
          return (
            <TouchableOpacity
              key={choice.key}
              onPress={() => {
                setTypingHeading(false);
                onChange(selected ? '' : choice.label);
              }}
              accessibilityRole="button"
              accessibilityState={{selected}}
              accessibilityLabel={choice.label}
              style={[
                gs.h45,
                gs.px14,
                gs.rounded12,
                gs.center,
                {backgroundColor: selected ? colors.primaryText : colors.containerColor},
              ]}>
              <PrimaryText
                size={13}
                weight={selected ? 'semibold' : 'regular'}
                color={selected ? colors.buttonText : colors.primaryText}>
                {choice.label}
              </PrimaryText>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          onPress={() => {
            setTypingHeading(true);
            if (!ownWord) {
              onChange('');
            }
          }}
          accessibilityRole="button"
          accessibilityState={{selected: typing}}
          accessibilityLabel={t('accounts.headingNew')}
          testID="heading-new"
          style={[
            gs.h45,
            gs.px14,
            gs.rounded12,
            gs.rowCenter,
            gs.gap6,
            gs.border1,
            styles.dashed,
            {
              borderColor: colors.inputBorder,
              backgroundColor: typing ? colors.primaryText : colors.primaryBackground,
            },
          ]}>
          <Icon name="plus" size={14} color={typing ? colors.buttonText : colors.primaryText} />
          <PrimaryText size={13} color={typing ? colors.buttonText : colors.primaryText}>
            {t('accounts.headingNew')}
          </PrimaryText>
        </TouchableOpacity>
      </View>
      {typing ? (
        <View style={gs.mt10}>
          <CustomInput
            colors={colors}
            input={heading}
            setInput={onChange}
            placeholder={t('accounts.groupPlaceholder')}
            label={t('accounts.headingOwn')}
            maxLength={ACCOUNT_KIND_MAX}
            autoCapitalize="words"
          />
        </View>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  dashed: {borderStyle: 'dashed'},
});
