import React from 'react';
import {Pressable, StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {Icon} from '../atoms/Icons';
import {useThemeColors} from '../hooks/useThemeColors';
import {REPEAT_CHOICES, type RepeatChoice, type RepeatState} from '../hooks/useRepeat';
import {formatDisplayDate} from '../../platform/dateFormat';
import {EntryLine} from './EntryLine';
import {gs} from '../globalStyles';
import type {ParseKeys} from 'i18next';

const CHOICE_LABEL: Record<RepeatChoice, ParseKeys> = {
  never: 'transaction.repeatNever',
  weekly: 'transaction.repeatWeek',
  monthly: 'transaction.repeatMonth',
  yearly: 'transaction.repeatYear',
};

/**
 * The add form's Repeat (boards a-add, a-add-repeat, a-add-in): a quiet
 * "Repeat  Never" line until tapped, then Never | Week | Month | Year and
 * what a repeat means: "Next on 22 Dec. Until its day it is a plan…".
 * Nothing when the user has no Pro (`repeat.shown`).
 */
export const RepeatPicker: React.FC<{repeat: RepeatState}> = ({repeat}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  if (!repeat.shown) {
    return null;
  }
  if (!repeat.open) {
    return (
      <EntryLine
        label={t('transaction.repeatLabel')}
        value={repeat.short}
        onPress={() => repeat.setOpen(true)}
        testID="repeat-line"
      />
    );
  }
  const sentence =
    repeat.cadence === null
      ? null
      : [
          t('transaction.repeatNext', {date: formatDisplayDate(repeat.next ?? '', 'dayMonth')}),
          repeat.endDate === null
            ? t('transaction.repeatEndsNever')
            : t('transaction.repeatEndsOn', {date: formatDisplayDate(repeat.endDate, 'date')}),
        ].join(' ');
  return (
    <View style={[gs.mt6, gs.rounded12, styles.card, {backgroundColor: colors.containerColor}]}>
      <View style={gs.rowBetweenCenter}>
        <View style={[gs.rowCenter, gs.gap8]}>
          <Icon name="repeat" size={16} color={colors.accentGreen} />
          <PrimaryText size={14} weight="medium">
            {t('transaction.repeatLabel')}
          </PrimaryText>
        </View>
        <PrimaryText size={13} numberOfLines={1} style={[gs.flexShrink, gs.ml12]}>
          {repeat.summary}
        </PrimaryText>
      </View>
      <View style={[gs.row, gs.gap6, gs.mt10]} accessibilityRole="radiogroup">
        {REPEAT_CHOICES.map(choice => {
          const selected = choice === repeat.choice;
          return (
            <Pressable
              key={choice}
              onPress={() => repeat.setChoice(choice)}
              accessibilityRole="radio"
              accessibilityState={{checked: selected}}
              accessibilityLabel={t(CHOICE_LABEL[choice])}
              style={[
                gs.rounded12,
                gs.px14,
                gs.center,
                styles.chip,
                {backgroundColor: selected ? colors.primaryText : colors.primaryBackground},
              ]}>
              <PrimaryText
                size={13}
                weight={selected ? 'semibold' : 'regular'}
                color={selected ? colors.buttonText : colors.primaryText}>
                {t(CHOICE_LABEL[choice])}
              </PrimaryText>
            </Pressable>
          );
        })}
      </View>
      {sentence ? (
        <TouchableOpacity
          onPress={repeat.toggleEnd}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={sentence}
          testID="repeat-ends"
          style={gs.mt10}>
          <PrimaryText size={11} color={colors.secondaryText} style={styles.sentence}>
            {sentence}
          </PrimaryText>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {paddingVertical: 12, paddingHorizontal: 14},
  chip: {height: 36},
  sentence: {lineHeight: 15},
});
