import React, {useState} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {AmountInput} from '../../../../ui/atoms/AmountInput';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {ListSection} from '../../../../ui/molecules/ListSection';
import {Row} from '../../../../ui/molecules/Row';
import {HeadingPicker} from '../../../../ui/molecules/HeadingPicker';
import {SegmentedControl} from '../../../../ui/molecules/SegmentedControl';
import {ToggleRow} from '../../../../ui/molecules/ToggleRow';
import {ChoiceChips} from '../../../../ui/molecules/ChoiceChips';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useLargeText} from '../../../../ui/hooks/useLargeText';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {ACCOUNT_NAME_MAX, sideOf} from '../../../../domain/accounts';
import {toDayKey} from '../../../../domain/dates';
import type {HomeStackParamList} from '../../../../navigation/types';
import {useAccountForm} from '../../hooks/useAccountForm';
import {nameSchema} from '../../../../i18n/validationSchema';
import {gs} from '../../../../ui/globalStyles';
import {useDiscardGuard} from '../../../../ui/hooks/useDiscardGuard';

/** A setting of the account: the row is the switch, its line says what it does (X8: ToggleRow). */
const SwitchLine: React.FC<{
  label: string;
  hint: string;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  testID?: string;
}> = ({label, hint, value, onChange, disabled = false, testID}) => (
  <ToggleRow title={label} subtitle={hint} value={value} onValueChange={onChange} disabled={disabled} testID={testID} />
);

/** A mark that cannot change here (A10): its name and its answer with the reason, as a line, not a switch. */
const FixedLine: React.FC<{title: string; reason: string; testID: string}> = ({title, reason, testID}) => (
  <Row title={title} subtitle={reason} chevron={false} accessibilityState={{disabled: true}} testID={testID} />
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
  // F143 (A4): Back asks before dropping a change; an edit's opening values are the account as read.
  useDiscardGuard(
    [
      form.name,
      form.side,
      form.heading,
      form.hasBalance,
      form.owedWay,
      form.balance,
      form.asOf,
      form.priced,
      form.paysWith,
      form.person,
      form.repayAmount,
      form.repayEvery,
      form.repayNext,
    ],
    form.ready,
  );
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showRepayPicker, setShowRepayPicker] = useState(false);
  // F116: at large text the date goes under the balance; beside it, it had half the row and cut its year.
  const largeText = useLargeText();

  return (
    <PrimaryView colors={colors}>
      <AppBar
        variant="form"
        // A13: "A person" makes a person, and the form says so.
        title={
          form.isEditing ? t('accounts.editTitle') : form.person ? t('accounts.addPersonTitle') : t('accounts.addTitle')
        }
        leading="back"
        onLeading={goBack}
      />
      {/* F95b (I-098): the form's body is FormScroll, as on every other form: Add is pinned above the
          keyboard, and a tap outside a field closes it. */}
      <FormScroll
        footer={
          <PrimaryButton
            onPress={() => logRejection(form.save())}
            colors={colors}
            buttonTitle={form.isEditing ? t('common.update') : t('accounts.addButton')}
            disabled={!form.isValid || form.saving || !form.ready}
          />
        }>
        <CustomInput
          colors={colors}
          input={form.name}
          setInput={form.setName}
          // A13, A18: the example fits what is being made.
          placeholder={
            form.person
              ? t('accounts.personNamePlaceholder')
              : form.side === 'owed'
                ? t('accounts.namePlaceholderOwed')
                : t('accounts.namePlaceholderHeld')
          }
          label={t('accounts.nameLabel')}
          maxLength={ACCOUNT_NAME_MAX}
          autoCapitalize="words"
          schema={form.person ? nameSchema : undefined}
          externalError={form.isDuplicate ? t('validation.duplicateDebtor') : undefined}
        />

        <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb6}>
          {t('accounts.itIs')}
        </PrimaryText>
        <SegmentedControl
          options={[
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
            testID="is-person"
          />
        ) : null}

        <HeadingPicker headings={form.headings} heading={form.heading} onChange={form.setHeading} />

        {/* A person is only a name and a heading: their lends and borrows go on their screen. */}
        {form.person ? null : (
          <ToggleRow
            title={t('accounts.hasBalance')}
            value={form.hasBalance}
            onValueChange={form.setHasBalance}
            testID="has-balance"
          />
        )}
        {form.hasBalance && !form.person ? (
          <>
            {form.side === 'owed' ? (
              <View style={gs.mb8}>
                <SegmentedControl
                  options={[
                    {key: 'iOwe', label: t('accounts.iOwe')},
                    {key: 'owedToMe', label: t('accounts.owedToMe')},
                  ]}
                  value={form.owedWay}
                  onChange={form.setOwedWay}
                />
              </View>
            ) : null}
            <View testID="balance-row" style={[largeText ? gs.col : gs.row, gs.gap8]}>
              <View style={largeText ? undefined : gs.flex1}>
                {/* K1: Held may be below zero (an overdrawn bank), on a keyboard with a minus. Owed has no
                  sign (I owe / Owed to me says which way it runs): the decimal pad, with Done on iOS (IOS-5). */}
                <AmountInput
                  value={form.balance}
                  onChangeText={form.setBalance}
                  label={form.balanceLabel}
                  allowNegative={form.side === 'held'}
                  error={form.balanceError}
                  returnKeyType="done"
                />
              </View>
              <View style={largeText ? undefined : gs.flex1}>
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
            <View style={[gs.px3, gs.mt5]}>
              <HintDisclosure id="accounts.openingBalanceSentence" text={t('accounts.openingBalanceSentence')} />
            </View>
          </>
        ) : null}

        {form.side === 'held' ? (
          <>
            {form.pricedLocked ? (
              // A10: fixed once made, so on Edit it is said with its reason, not shown as a dead switch.
              <FixedLine
                title={t('accounts.pricedLabel')}
                reason={form.priced ? t('accounts.pricedFixedYes') : t('accounts.pricedFixedNo')}
                testID="priced-fixed"
              />
            ) : (
              <ToggleRow
                title={t('accounts.pricedLabel')}
                value={form.priced}
                onValueChange={form.setPriced}
                testID="priced"
              />
            )}
            {/* P5-A2: priced is fixed once made, so on create its line is always said in full; on edit it
                teaches for three views, then sits behind an (i) like the other explainers. */}
            {form.isEditing ? (
              <HintDisclosure id="accounts.pricedHint" text={t('accounts.pricedHint')} />
            ) : (
              <PrimaryText token="meta" color={colors.secondaryText}>
                {t('accounts.pricedHint')}
              </PrimaryText>
            )}
          </>
        ) : null}
        {form.person ? null : (
          <>
            {form.paysLocked ? (
              // A10: the default account always pays; a priced one never does.
              <FixedLine
                title={t('accounts.paysLabel')}
                reason={form.loaded?.isDefault ? t('accounts.paysFixedDefault') : t('accounts.paysFixedPriced')}
                testID="pays-fixed"
              />
            ) : (
              <ToggleRow
                title={t('accounts.paysLabel')}
                value={form.paysWith}
                onValueChange={form.setPaysWith}
                testID="pays-with"
              />
            )}
            {/* A11: on Owed the switch is what makes a card (pays) or a loan (does not). */}
            {form.side === 'owed' ? (
              <HintDisclosure key="owed" id="accounts.paysHintOwed" text={t('accounts.paysHintOwed')} />
            ) : (
              <HintDisclosure key="held" id="accounts.paysHint" text={t('accounts.paysHint')} />
            )}
          </>
        )}

        {form.repayOffered ? (
          // A12, ruling D-O W3: a repayment repeats as a move from the default account (Coming up).
          <View style={gs.mt15} testID="repayment">
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb6}>
              {t('accounts.repayLabel')}
            </PrimaryText>
            <AmountInput
              value={form.repayAmount}
              onChangeText={form.setRepayAmount}
              accessibilityLabel={t('accounts.repayLabel')}
              error={form.repayError}
              returnKeyType="done"
            />
            {form.repayAmount.trim() !== '' ? (
              <>
                <PrimaryText token="meta" color={colors.secondaryText} style={[gs.mt10, gs.mb6]}>
                  {t('accounts.repayOften')}
                </PrimaryText>
                <ChoiceChips
                  choices={[
                    {key: 'week', label: t('accounts.everyWeek')},
                    {key: 'twoWeeks', label: t('accounts.everyTwoWeeks')},
                    {key: 'month', label: t('accounts.everyMonth')},
                  ]}
                  value={form.repayEvery}
                  onChange={form.setRepayEvery}
                />
                <View style={gs.mt10}>
                  <DatePicker
                    setShowDatePicker={setShowRepayPicker}
                    createdAt={`${form.repayNext}T09:00:00`}
                    showDatePicker={showRepayPicker}
                    setCreatedAt={value => form.setRepayNext(toDayKey(value))}
                    label={t('accounts.repayNext')}
                    minDate={new Date()}
                  />
                </View>
              </>
            ) : null}
            <PrimaryText token="meta" color={colors.secondaryText} style={[gs.px3, gs.mt5]}>
              {t('accounts.repayHint')}
            </PrimaryText>
          </View>
        ) : null}

        {form.loaded ? (
          <ListSection style={gs.mt20}>
            {form.canMakeDefault ? (
              <Row
                icon="star"
                title={t('accounts.makeDefault')}
                subtitle={t('accounts.makeDefaultSubtitle')}
                onPress={() => logRejection(form.makeDefault())}
                chevron={false}
              />
            ) : null}
            {form.loaded.isDefault ? null : (
              <Row
                icon="archive"
                title={form.loaded.active ? t('accounts.closeAccount') : t('accounts.reopenAccount')}
                onPress={() => logRejection(form.toggleClosed())}
                chevron={false}
              />
            )}
          </ListSection>
        ) : null}
      </FormScroll>
    </PrimaryView>
  );
};
