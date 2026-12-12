import {View} from 'react-native';
import React from 'react';
import {useTranslation} from 'react-i18next';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {useChooseCurrency} from './useChooseCurrency';
import {OnboardingStep} from '../../components/OnboardingStep';
import {CurrencySymbolPicker} from '../../../../ui/molecules/CurrencySymbolPicker';
import {gs} from '../../../../ui/globalStyles';
import {logRejection} from '../../../../platform/errorLog';
import {goBack} from '../../../../platform/navigationUtils';

export const ChooseCurrencyScreen = () => {
  const {
    colors,
    search,
    filteredCurrencies,
    selectedCurrency,
    isSubmitting,
    handleCurrencySubmit,
    handleSearch,
    handleCurrencySelect,
  } = useChooseCurrency();
  const {t} = useTranslation();

  return (
    <OnboardingStep
      title={t('chooseCurrency.heading')}
      onBack={() => goBack()}
      footer={
        <PrimaryButton
          onPress={() => logRejection(handleCurrencySubmit())}
          colors={colors}
          buttonTitle={t('common.continue')}
          disabled={!selectedCurrency || isSubmitting}
        />
      }
      // The grid scrolls by itself between the search field and Continue.
      scroll={false}>
      {/* X9: the app's field, with the search glyph in front. */}
      <View style={gs.mb15}>
        <CustomInput
          colors={colors}
          input={search}
          setInput={handleSearch}
          placeholder={t('chooseCurrency.searchPlaceholder')}
          leading="search"
        />
      </View>

      {/* The grid scrolls itself so FlashList virtualises it (S6, v2.7.1); a
          wrapping ScrollView made it lay out all 153 cells. keyboardShouldPersistTaps
          + keyboardDismissMode replace the screen-wide TouchableWithoutFeedback
          (2.6.6): they dismiss the keyboard without taking the touch responder
          away from the list, and a tap on a cell selects it on the first try. */}
      <CurrencySymbolPicker
        filteredCurrencies={filteredCurrencies}
        selectedCurrency={selectedCurrency}
        handleCurrencySelect={handleCurrencySelect}
        query={search}
        scrollEnabled
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        style={gs.flex1}
      />
    </OnboardingStep>
  );
};
