import React, {useState} from 'react';
import {Platform, ScrollView, Switch, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {ListSection} from '../../../../ui/molecules/ListSection';
import {ListRow} from '../../../../ui/molecules/ListRow';
import {HeadingPicker} from '../../../../ui/molecules/HeadingPicker';
import {Segments} from '../../../../ui/molecules/Segments';
import {useThemeColors, type ThemeColors} from '../../../../ui/hooks/useThemeColors';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {ACCOUNT_NAME_MAX, sideOf} from '../../../../domain/accounts';
import {toDayKey} from '../../../../domain/dates';
import type {HomeStackParamList} from '../../../../navigation/types';
import {useAccountForm} from '../../hooks/useAccountForm';
import {nameSchema} from '../../../../i18n/validationSchema';
import {gs} from '../../../../ui/globalStyles';

/** A label with a switch at its end, and the line that says what it does (the `line` rows of the boards). */
const SwitchLine: React.FC<{
  label: string;
  hint: string;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  colors: ThemeColors;
  testID?: string;
}> = ({label, hint, value, onChange, disabled = false, colors, testID}) => (
  <View style={gs.mt10}>
    <View style={[gs.rowBetweenCenter, gs.h45]}>
      <PrimaryText size={14} weight="medium" style={gs.flexShrink}>
        {label}
      </PrimaryText>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        testID={testID}
        trackColor={{false: colors.inputBorder, true: colors.accentGreen}}
      />
    </View>
    <PrimaryText size={11} color={colors.secondaryText} style={gs.px3}>
      {hint}
    </PrimaryText>
  </View>
);

/**
 * Add account, the same form from Money (Held chosen) and from Debts (Owed
 * chosen) (boards a-add-account, a-add-owed): Name; It is Held or Owed; List
 * under one of the owner's headings, or a new one; a balance it already has,
 * as of a day; whether a market price sets its worth (Held only; fixed once
 * made); whether it pays. Editing an account opens the same form, with
 * "Make default" and "Close" at its foot. A new entry on Owed may be "A
 * person": then neither priced nor paying applies, and a person is made
 * (audit 2026-11-29, owner answer 1).
 */
export const AccountFormScreen = () => {
  const params = useRoute<RouteProp<HomeStackParamList, 'AccountFormScreen'>>().params;
  const accountId = params?.accountId;
  const startSide = params?.side ?? (params?.accountClass ? sideOf(params.accountClass) : 'held');
  const {t} = useTranslation();
  const colors = useThemeColors();
  const form = useAccountForm(accountId, startSide);
  const [showDatePicker, setShowDatePicker] = useState(false);

  return (
    <PrimaryView colors={colors}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        // iOS: the page makes room for the keyboard, so Add can be scrolled to while it is up (IOS-5).
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={gs.pb80}>
        <View style={[gs.mb10, gs.mt20]}>
          <AppHeader
            onPress={goBack}
            colors={colors}
            text={form.isEditing ? t('accounts.editTitle') : t('accounts.addTitle')}
          />
        </View>

        <CustomInput
          colors={colors}
          input={form.name}
          setInput={form.setName}
          placeholder={t('accounts.namePlaceholder')}
          label={t('accounts.nameLabel')}
          maxLength={ACCOUNT_NAME_MAX}
          autoCapitalize="words"
          schema={form.person ? nameSchema : undefined}
          externalError={form.isDuplicate ? t('validation.duplicateDebtor') : undefined}
        />

        <PrimaryText size={12} color={colors.secondaryText} style={gs.mb6}>
          {t('accounts.itIs')}
        </PrimaryText>
        <Segments
          choices={[
            {key: 'held', label: t('accounts.itIsHeld')},
            {key: 'owed', label: t('accounts.itIsOwed')},
          ]}
          value={form.side}
          onChange={form.setSide}
          disabled={form.sideLocked}
        />
        {form.personOffered ? (
          <SwitchLine
            label={t('accounts.isPerson')}
            hint={t('debts.meansPerson')}
            value={form.person}
            onChange={form.setPerson}
            colors={colors}
            testID="is-person"
          />
        ) : null}

        <HeadingPicker headings={form.headings} heading={form.heading} onChange={form.setHeading} />

        {/* A person is only a name and a heading: their lends and borrows go on their screen. */}
        {form.person ? null : (
          <View style={[gs.rowBetweenCenter, gs.h45, gs.mt10]}>
            <PrimaryText size={14} weight="medium">
              {t('accounts.hasBalance')}
            </PrimaryText>
            <Switch
              value={form.hasBalance}
              onValueChange={form.setHasBalance}
              accessibilityLabel={t('accounts.hasBalance')}
              testID="has-balance"
              trackColor={{false: colors.inputBorder, true: colors.accentGreen}}
            />
          </View>
        )}
        {form.hasBalance && !form.person ? (
          <>
            {form.side === 'owed' ? (
              <View style={gs.mb8}>
                <Segments
                  choices={[
                    {key: 'iOwe', label: t('accounts.iOwe')},
                    {key: 'owedToMe', label: t('accounts.owedToMe')},
                  ]}
                  value={form.owedWay}
                  onChange={form.setOwedWay}
                />
              </View>
            ) : null}
            <View style={[gs.row, gs.gap8]}>
              <View style={gs.flex1}>
                <CustomInput
                  colors={colors}
                  input={form.balance}
                  setInput={form.setBalance}
                  placeholder={t('accounts.balance')}
                  // Both sides: a keyboard with a Done key (iOS's number pad has none, IOS-5). On
                  // Owed a minus is dropped as typed; I owe / Owed to me says which way it runs.
                  keyboardType="numbers-and-punctuation"
                  returnKeyType="done"
                />
              </View>
              <View style={gs.flex1}>
                <DatePicker
                  setShowDatePicker={setShowDatePicker}
                  createdAt={`${form.asOf}T09:00:00`}
                  showDatePicker={showDatePicker}
                  setCreatedAt={value => form.setAsOf(toDayKey(value))}
                  maxDate={new Date()}
                  shownText={form.fromStart ? t('accounts.fromTheStart') : undefined}
                />
              </View>
            </View>
            <PrimaryText size={11} color={colors.secondaryText} style={[gs.px3, gs.mt5]}>
              {t('accounts.openingSentence')}
            </PrimaryText>
          </>
        ) : null}

        {form.side === 'held' ? (
          <SwitchLine
            label={t('accounts.pricedLabel')}
            hint={t('accounts.pricedHint')}
            value={form.priced}
            onChange={form.setPriced}
            disabled={form.pricedLocked}
            colors={colors}
            testID="priced"
          />
        ) : null}
        {form.person ? null : (
          <SwitchLine
            label={t('accounts.paysLabel')}
            hint={t('accounts.paysHint')}
            value={form.paysWith}
            onChange={form.setPaysWith}
            disabled={form.paysLocked}
            colors={colors}
            testID="pays-with"
          />
        )}

        <View style={gs.mt15}>
          <PrimaryButton
            onPress={() => logRejection(form.save())}
            colors={colors}
            buttonTitle={form.isEditing ? t('common.update') : t('accounts.addButton')}
            disabled={!form.isValid || form.saving || !form.ready}
          />
        </View>

        {form.loaded ? (
          <ListSection style={gs.mt20}>
            {form.canMakeDefault ? (
              <ListRow
                icon="star"
                title={t('accounts.makeDefault')}
                subtitle={t('accounts.makeDefaultSubtitle')}
                onPress={() => logRejection(form.makeDefault())}
                chevron={false}
              />
            ) : null}
            {form.loaded.isDefault ? null : (
              <ListRow
                icon="archive"
                title={form.loaded.active ? t('accounts.closeAccount') : t('accounts.reopenAccount')}
                onPress={() => logRejection(form.toggleClosed())}
                chevron={false}
              />
            )}
          </ListSection>
        ) : null}
      </ScrollView>
    </PrimaryView>
  );
};
