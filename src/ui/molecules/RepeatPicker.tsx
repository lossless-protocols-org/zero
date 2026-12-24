import React from 'react';
import {StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {Icon} from '../atoms/Icons';
import {useThemeColors} from '../hooks/useThemeColors';
import {REPEAT_CHOICES, type RepeatChoice, type RepeatState} from '../hooks/useRepeat';
import {formatDisplayDate} from '../../platform/dateFormat';
import {ChoiceChips} from './ChoiceChips';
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
 * "Repeat  Never" line until tapped, then Never | Week | Month | Year, what
 * a repeat means ("Next on 22 Dec. Until its day it is a plan…") and an
 * "Ends  Never ›" row (F18).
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
  return (
    <View style={[gs.mt6, gs.rounded12, styles.card, {backgroundColor: colors.containerColor}]}>
      <View style={[gs.rowBetweenCenter, gs.mb10]}>
        <View style={[gs.rowCenter, gs.gap8]}>
          <Icon name="repeat" size={16} color={colors.positive} />
          <PrimaryText token="body" weight="medium">
            {t('transaction.repeatLabel')}
          </PrimaryText>
        </View>
        <PrimaryText token="meta" numberOfLines={1} style={[gs.flexShrink, gs.ml12]}>
          {repeat.summary}
        </PrimaryText>
      </View>
      {/* F21: the shared chips, 40 to look at (growing with the text) and 48 to touch, wrapping at large text. */}
      <ChoiceChips
        choices={REPEAT_CHOICES.map(choice => ({key: choice, label: t(CHOICE_LABEL[choice])}))}
        value={repeat.choice}
        onChange={repeat.setChoice}
      />
      {repeat.cadence === null ? null : (
        <>
          {/* F18: what a repeat is, a line of its own; the end day is a row that opens its picker. */}
          {/* Nothing to come (a back-dated repeat whose end day has passed): no "Next on" with a blank day. */}
          {repeat.next === null ? null : (
            <PrimaryText token="meta" color={colors.secondaryText}>
              {t('transaction.repeatNext', {date: formatDisplayDate(repeat.next, 'dayMonth')})}
            </PrimaryText>
          )}
          <EntryLine
            label={t('transaction.endsLabel')}
            value={repeat.endDate === null ? t('transaction.endsNever') : formatDisplayDate(repeat.endDate, 'date')}
            onPress={repeat.pickEnd}
            testID="repeat-ends"
          />
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {paddingVertical: 12, paddingHorizontal: 14},
});
