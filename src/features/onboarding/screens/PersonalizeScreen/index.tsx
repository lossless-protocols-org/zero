import {TouchableOpacity} from 'react-native';
import React from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {usePersonalize} from './usePersonalize';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {OnboardingStep} from '../../components/OnboardingStep';
import {gs} from '../../../../ui/globalStyles';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';

export const PersonalizeScreen = () => {
  const {colors, setName, name, handleSubmit, handleSkip, nameSchema} = usePersonalize();
  const {t} = useTranslation();
  const isValid = nameSchema.isValid(name);

  return (
    <OnboardingStep
      title={t('personalize.heading')}
      // O8 + D-E: the name is shown only in Settings (no greeting anywhere).
      subtitle={t('personalize.nameNote')}
      onBack={() => goBack()}
      topEnd={
        <TouchableOpacity
          style={[gs.minTouch, gs.justifyCenter, gs.px10]}
          onPress={() => logRejection(handleSkip())}
          accessibilityRole="button">
          <PrimaryText token="meta" weight="medium" color={colors.secondaryText}>
            {t('common.skip')}
          </PrimaryText>
        </TouchableOpacity>
      }
      // O5: pinned above the keyboard, so it is never under it.
      footer={
        <PrimaryButton
          onPress={() => logRejection(handleSubmit())}
          colors={colors}
          buttonTitle={t('common.continue')}
          disabled={!isValid}
        />
      }>
      <CustomInput
        input={name}
        label={t('personalize.nameLabel')}
        colors={colors}
        placeholder={t('personalize.namePlaceholder')}
        setInput={setName}
        schema={nameSchema}
        // The step is only this field: the keyboard is up when it opens (F04).
        autoFocus
        // O5: return submits, as Continue does.
        returnKeyType="done"
        onSubmitEditing={() => {
          if (isValid) {
            logRejection(handleSubmit());
          }
        }}
      />
    </OnboardingStep>
  );
};
