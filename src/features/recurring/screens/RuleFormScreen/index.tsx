import React, {useState} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {ToggleRow} from '../../../../ui/molecules/ToggleRow';
import {ListSection} from '../../../../ui/molecules/ListSection';
import {Row} from '../../../../ui/molecules/Row';
import {PickerField} from '../../../../ui/molecules/PickerField';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {AmountInput} from '../../../../ui/atoms/AmountInput';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {CategoryQuickPick} from '../../../../ui/molecules/CategoryQuickPick';
import {Stepper} from '../../../../ui/atoms/Stepper';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {displayAccountName} from '../../../../i18n/displayNames';
import {expenseDescriptionSchema} from '../../../../i18n/validationSchema';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {toDayKey} from '../../../../domain/dates';
import {CADENCES, MAX_INTERVAL, RULE_TARGETS} from '../../../../domain/recurrence';
import type {HomeStackParamList} from '../../../../navigation/types';
import {useRuleForm} from '../../hooks/useRuleForm';
import {ChoiceChips} from '../../../../ui/molecules/ChoiceChips';
import {CADENCE_LABEL, KIND_LABEL, REMIND_CHOICES, STEP_LABELS, scheduleText} from '../../ruleCopy';
import {gs} from '../../../../ui/globalStyles';
import {useDiscardGuard} from '../../../../ui/hooks/useDiscardGuard';
import {RecordGate} from '../../../../ui/molecules/RecordGate';

/** Add or edit something that repeats: what it is, how much, where, how often, from when, and a reminder. */
export const RuleFormScreen = () => {
  const params = useRoute<RouteProp<HomeStackParamList, 'RuleFormScreen'>>().params;
  const {t} = useTranslation();
  const colors = useThemeColors();
  const form = useRuleForm(params?.ruleId, params?.fromEntryId);
  // F143 (A4): Back asks before dropping a change; an edit's opening values are the rule as read.
  useDiscardGuard(
    [
      form.target,
      form.title,
      form.amount,
      form.varies,
      form.categoryId,
      form.from?.id,
      form.to?.id,
      form.cadence,
      form.interval,
      form.startPicker,
      form.endDate,
      form.remindDaysBefore,
    ],
    form.ready,
  );
  const [showStart, setShowStart] = useState(false);
  const [showEnd, setShowEnd] = useState(false);
  const selected = form.categories.find(category => category.id === form.categoryId);
  const schedule = scheduleText(form.cadence, form.interval, t);
  // X28: the app's picker field, as Move and Settle use.
  const accountField = (label: string, name: string, onPress: () => void) => (
    <PickerField label={label} value={name} onPress={onPress} style={gs.mb10} />
  );
  if (form.missing) {
    // B175: the rule was deleted behind this form: said as on every screen of a record that is gone.
    return <RecordGate state={{status: 'missing'}}>{() => <></>}</RecordGate>;
  }

  return (
    <PrimaryView colors={colors}>
      <AppBar
        variant="form"
        title={form.isEditing ? t('recurring.editTitle') : t('recurring.addTitle')}
        leading="back"
        onLeading={goBack}
      />
      {/* CU8: longer than a screen, it scrolls; Save is pinned under it, above the keyboard. */}
      <FormScroll
        contentStyle={gs.pb20}
        footer={
          <View>
            {/* B21: a Save that is off says why, above it. */}
            {form.whyOff ? (
              <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb8}>
                {form.whyOff}
              </PrimaryText>
            ) : null}
            <PrimaryButton
              onPress={() => logRejection(form.save())}
              colors={colors}
              buttonTitle={form.isEditing ? t('common.update') : t('recurring.add')}
              disabled={!form.isValid || form.saving}
            />
          </View>
        }>
        <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb8}>
          {t('recurring.targetLabel')}
        </PrimaryText>
        <ChoiceChips
          choices={RULE_TARGETS.map(key => ({key, label: t(KIND_LABEL[key])}))}
          value={form.target}
          onChange={form.setTarget}
        />

        <CustomInput
          colors={colors}
          input={form.title}
          setInput={form.setTitle}
          placeholder={t('recurring.titlePlaceholder')}
          label={t('recurring.titleLabel')}
          schema={expenseDescriptionSchema}
          returnKeyType="done"
        />

        <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb5}>
          {t('recurring.amountLabel')}
        </PrimaryText>
        {form.varies ? null : (
          <AmountInput
            value={form.amount}
            onChangeText={form.setAmount}
            returnKeyType="done"
            accessibilityLabel={t('recurring.amountLabel')}
            error={form.amountError}
            style={gs.mb10}
          />
        )}
        <ToggleRow title={t('recurring.varies')} value={form.varies} onValueChange={form.setVaries} />
        {/* B5 §6: the explainer teaches for three views, then steps behind an (i). */}
        <View style={gs.mb15}>
          <HintDisclosure id="recurring.variesHint" text={t('recurring.variesHint')} />
        </View>

        {/* What makes it a recurring entry comes straight after what it is: how often, and from when. */}
        <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb8}>
          {t('recurring.repeatsLabel')}
        </PrimaryText>
        <ChoiceChips
          choices={CADENCES.map(key => ({key, label: t(CADENCE_LABEL[key])}))}
          value={form.cadence}
          onChange={form.setCadence}
        />
        {/* CU1: "every N" with Fewer and More, each a 48 box named with the unit. */}
        <View style={[gs.rowBetweenCenter, gs.mb15]}>
          <PrimaryText token="body" style={gs.flexShrink}>
            {schedule}
          </PrimaryText>
          <Stepper
            value={form.interval}
            min={1}
            max={MAX_INTERVAL}
            onChange={form.setIntervalCount}
            label={schedule}
            fewerLabel={t(STEP_LABELS[form.cadence].fewer)}
            moreLabel={t(STEP_LABELS[form.cadence].more)}
          />
        </View>

        <DatePicker
          setShowDatePicker={setShowStart}
          createdAt={form.startPicker}
          showDatePicker={showStart}
          setCreatedAt={form.setStartPicker}
          label={t('recurring.startLabel')}
        />

        {form.target === 'transfer' ? (
          <>
            {accountField(t('recurring.fromLabel'), form.from ? displayAccountName(form.from.name, t) : '', () =>
              form.pickAccount('from'),
            )}
            {accountField(t('recurring.toLabel'), form.to ? displayAccountName(form.to.name, t) : '', () =>
              form.pickAccount('to'),
            )}
          </>
        ) : (
          <>
            {accountField(t('recurring.accountLabel'), form.from ? displayAccountName(form.from.name, t) : '', () =>
              form.pickAccount('from'),
            )}
            <PrimaryText token="meta" color={colors.secondaryText} style={[gs.mb8, gs.mt5]}>
              {t('recurring.categoryLabel')}
            </PrimaryText>
            {/* CU8: the five most used, then More, as Add spent offers them; the grid pushed Save away. */}
            <CategoryQuickPick
              categories={form.categories}
              selected={selected}
              onSelect={category => form.setCategoryId(category.id ?? '')}
            />
          </>
        )}

        <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb8}>
          {t('recurring.endLabel')}
        </PrimaryText>
        <ChoiceChips
          choices={[
            {key: 'never', label: t('recurring.noEnd')},
            {key: 'on', label: t('recurring.pickEnd')},
          ]}
          value={form.endDate === null ? 'never' : 'on'}
          onChange={key => form.setEndDate(key === 'never' ? null : (form.endDate ?? toDayKey(form.startPicker)))}
        />
        {form.endDate !== null ? (
          <DatePicker
            setShowDatePicker={setShowEnd}
            createdAt={`${form.endDate}T09:00:00`}
            showDatePicker={showEnd}
            setCreatedAt={value => form.setEndDate(toDayKey(value))}
            label={t('recurring.endLabel')}
            minDate={new Date(`${toDayKey(form.startPicker)}T00:00:00`)}
          />
        ) : null}

        <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb8}>
          {t('recurring.remindLabel')}
        </PrimaryText>
        <ChoiceChips
          choices={REMIND_CHOICES.map(key => ({
            key,
            label:
              key === null
                ? t('recurring.remindNone')
                : key === 0
                  ? t('recurring.remindSameDay')
                  : t('recurring.remindDaysBefore', {count: key}),
          }))}
          value={form.remindDaysBefore}
          onChange={form.setRemindDaysBefore}
        />
        {/* C9: with notifications off for zero, the Reminder field says so on every visit. */}
        {form.remindersOff && form.remindDaysBefore !== null ? (
          <PrimaryText token="meta" color={colors.attention} style={gs.mb10}>
            {t('recurring.permissionOff')}
          </PrimaryText>
        ) : null}

        {form.loaded ? (
          <>
            {/* B168: no Pause on a rule it would not change (ended, or waiting for a category or an account). */}
            {form.canPause ? (
              <ListSection>
                <Row
                  icon="repeat"
                  title={form.loaded.status === 'paused' ? t('recurring.resume') : t('recurring.pause')}
                  onPress={() => logRejection(form.togglePaused())}
                  chevron={false}
                />
              </ListSection>
            ) : null}
            {/* F25: Delete last, after a gap, as a danger text button (Move, Money in, Refund alike). */}
            <View style={[gs.mt24, gs.mb20]}>
              <PrimaryButton
                onPress={() => logRejection(form.remove())}
                colors={colors}
                buttonTitle={t('recurring.delete')}
                variant="dangerText"
              />
            </View>
          </>
        ) : null}
      </FormScroll>
    </PrimaryView>
  );
};
