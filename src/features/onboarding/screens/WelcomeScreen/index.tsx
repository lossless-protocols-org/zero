import {View} from 'react-native';
import React from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {Carousel} from '../../components/Carousel';
import {OnboardingStep} from '../../components/OnboardingStep';
import {useWelcome} from './useWelcome';
import {gs} from '../../../../ui/globalStyles';
import {logRejection} from '../../../../platform/errorLog';

/** The first step (O1): the tagline is its subtitle; there is no step before it, so no back control. */
export const WelcomeScreen = () => {
  const {colors, isBusy, handleAlreadyUser, handleNewUser} = useWelcome();
  const {t} = useTranslation();

  return (
    <OnboardingStep
      title={
        <>
          {t('welcome.title')}{' '}
          <PrimaryText token="screenTitle" weight="bold" color={colors.positive}>
            zero
          </PrimaryText>
        </>
      }
      subtitle={t('welcome.tagline')}
      footer={
        <View style={gs.gap12}>
          <PrimaryButton
            onPress={() => logRejection(handleNewUser())}
            colors={colors}
            buttonTitle={t('common.getStarted')}
            loading={isBusy}
          />
          <PrimaryButton
            onPress={handleAlreadyUser}
            colors={colors}
            buttonTitle={t('backup.iHaveBackup')}
            variant="outline"
          />
        </View>
      }>
      <View style={[gs.flex1, gs.justifyCenter]}>
        <Carousel />
      </View>
    </OnboardingStep>
  );
};
