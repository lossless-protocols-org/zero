import {View} from 'react-native';
import React, {memo} from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../ui/atoms/FormScroll';
import {goBack} from '../../../platform/navigationUtils';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {AppBar} from '../../../ui/molecules/AppBar';
import {HeadingPicker} from '../../../ui/molecules/HeadingPicker';
import {CustomInput} from '../../../ui/atoms/CustomInput';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {logRejection} from '../../../platform/errorLog';
import {nameSchema} from '../../../i18n/validationSchema';
import {useDebtorForm, type EditedDebtor} from '../hooks/useDebtorForm';
import {useDiscardGuard} from '../../../ui/hooks/useDiscardGuard';

interface DebtorEntryProps {
  /** The debtor being edited; absent when adding one. */
  editing?: EditedDebtor;
}

const DebtorEntryComponent: React.FC<DebtorEntryProps> = ({editing}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const {debtorTitle, setDebtorTitle, headings, heading, setHeading, isDuplicate, isValid, save} =
    useDebtorForm(editing);
  useDiscardGuard([debtorTitle, heading]); // F143 (A4): Back asks before dropping a change

  return (
    <PrimaryView colors={colors}>
      <AppBar
        variant="form"
        title={editing ? t('debtor.editTitle') : t('debtor.addTitle')}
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
          <CustomInput
            colors={colors}
            input={debtorTitle}
            setInput={setDebtorTitle}
            placeholder={t('accounts.personNamePlaceholder')}
            label={t('debtor.nameLabel')}
            schema={nameSchema}
            externalError={isDuplicate ? t('validation.duplicateDebtor') : undefined}
          />
          <HeadingPicker headings={headings} heading={heading} onChange={setHeading} />
        </View>
      </FormScroll>
    </PrimaryView>
  );
};

export const DebtorEntry = memo(DebtorEntryComponent);
