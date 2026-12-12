import React, {useState, memo, useRef} from 'react';
import {View, TouchableOpacity, TextInput} from 'react-native';
import {useTranslation} from 'react-i18next';
import {AppBar} from '../../../ui/molecules/AppBar';
import {CustomInput} from '../../../ui/atoms/CustomInput';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {PrimaryView} from '../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../ui/atoms/FormScroll';
import {goBack} from '../../../platform/navigationUtils';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {DatePicker} from '../../../ui/atoms/DatePicker';
import {BORROW, LEND} from '../../../domain/debtType';
import {logRejection} from '../../../platform/errorLog';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {gs} from '../../../ui/globalStyles';
import {AmountInput} from '../../../ui/atoms/AmountInput';
import {useDebtForm, type EditedDebt} from '../hooks/useDebtForm';
import {AccountRow} from '../../../ui/molecules/AccountRow';
import {useDiscardGuard} from '../../../ui/hooks/useDiscardGuard';

interface DebtEntryProps {
  debtor: {debtorId: string; debtorName: string};
  /** The debt being edited; absent when adding one. */
  editing?: EditedDebt;
}

const DebtEntryComponent: React.FC<DebtEntryProps> = ({debtor, editing}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const {debtorName} = debtor;
  const [showDatePicker, setShowDatePicker] = useState(false);
  const amountRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const {
    nameSchema,
    debtName,
    setDebtName,
    debtAmount,
    setDebtAmount,
    createdAt,
    setCreatedAt,
    debtsType,
    setDebtsType,
    debtAmountError,
    isValid,
    handleAmountBlur,
    save,
    account,
  } = useDebtForm(debtor.debtorId, editing);
  useDiscardGuard([debtName, debtAmount, createdAt, debtsType, account.chosen]); // F143 (A4): Back asks before dropping a change

  return (
    <PrimaryView colors={colors}>
      <AppBar
        variant="form"
        title={editing ? t('debt.editTitle') : t('debt.addTitle')}
        leading="back"
        onLeading={goBack}
      />
      <FormScroll
        footer={
          <PrimaryButton
            onPress={() => logRejection(save())}
            colors={colors}
            buttonTitle={editing ? t('common.update') : t('common.add')}
            disabled={!isValid}
          />
        }>
        <View>
          <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb8}>
            {debtorName}
          </PrimaryText>
          <View style={[gs.row, gs.gap8, gs.mb15]}>
            {([BORROW, LEND] as const).map(debtTypeOption => {
              const isSelected = debtsType === debtTypeOption;
              const label = debtTypeOption === BORROW ? t('debts.borrowing') : t('debts.lending');
              let bgColor = colors.secondaryAccent;
              if (isSelected && debtTypeOption === BORROW) {
                bgColor = colors.owed;
              } else if (isSelected) {
                bgColor = colors.positiveFill;
              }
              return (
                <TouchableOpacity
                  key={debtTypeOption}
                  onPress={() => setDebtsType(debtTypeOption)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{selected: isSelected}}
                  accessibilityLabel={label}
                  style={[gs.py8, gs.minTouch, gs.px14, gs.rounded12, gs.center, {backgroundColor: bgColor}]}>
                  <PrimaryText
                    token="meta"
                    weight={isSelected ? 'semibold' : 'regular'}
                    color={
                      isSelected
                        ? debtTypeOption === BORROW
                          ? colors.onDanger
                          : colors.onPositiveFill
                        : colors.primaryText
                    }>
                    {label}
                  </PrimaryText>
                </TouchableOpacity>
              );
            })}
          </View>

          <CustomInput
            colors={colors}
            input={debtName}
            setInput={setDebtName}
            placeholder={t('debt.descriptionPlaceholder')}
            label={t('transaction.descriptionLabel')}
            schema={nameSchema}
            returnKeyType="next"
            onSubmitEditing={() => amountRef.current?.focus()}
          />

          <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb5}>
            {t('transaction.amountLabel')}
          </PrimaryText>
          <AmountInput
            ref={amountRef}
            value={debtAmount}
            onChangeText={setDebtAmount}
            onBlur={handleAmountBlur}
            returnKeyType="done"
            accessibilityLabel={t('transaction.amountLabel')}
            style={debtAmountError.length > 0 ? gs.mb5 : gs.mb15}
          />
          {debtAmountError.length > 0 && (
            <View style={gs.mb10}>
              {debtAmountError.map((error: {message: string}) => (
                <View key={error.message}>
                  <PrimaryText token="meta" color={colors.error}>
                    {error.message}
                  </PrimaryText>
                </View>
              ))}
            </View>
          )}

          <DatePicker
            setShowDatePicker={setShowDatePicker}
            createdAt={createdAt}
            showDatePicker={showDatePicker}
            setCreatedAt={setCreatedAt}
            label={t('transaction.dateLabel')}
            maxDate={new Date()}
          />

          <AccountRow {...account} />
        </View>
      </FormScroll>
    </PrimaryView>
  );
};

export const DebtEntry = memo(DebtEntryComponent);
