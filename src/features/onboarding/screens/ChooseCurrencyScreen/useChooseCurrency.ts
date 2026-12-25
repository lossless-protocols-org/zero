import {useState, useCallback, useEffect, useRef} from 'react';
import {Keyboard} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {OnboardingStackParamList} from '../../../../navigation/types';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useAppSelector} from '../../../../store/hooks';
import {selectUserId} from '../../../../store/slices/userIdSlice';
import {createCurrency} from '../../../../data/services/currencyService';
import {isOnboardedPreference} from '../../../../platform/onboarding';
import currencies from '../../../../../assets/jsons/currencies.json';
import {filterCurrencies, orderCurrencies} from '../../../../domain/currencySearch';
import {getDeviceCurrencyCode} from '../../../../platform/locale';
import {useTranslation} from 'react-i18next';
import {useDialog} from '../../../../ui/context/DialogContext';
import {appendErrorLog} from '../../../../platform/errorLog';

interface CurrencySelection {
  code: string;
  symbol: string;
  name: string;
}

/**
 * How long Continue waits for the step to report that it has opened, at most: the push takes
 * about 350 ms, and a missed event must never leave the last step without a way on.
 */
const OPEN_FALLBACK_MS = 1000;

/** O6: the device's currency first, then A–Z by name; read once, when the step opens. */
const orderedCurrencies = (): CurrencySelection[] => orderCurrencies(currencies, getDeviceCurrencyCode());

export const useChooseCurrency = () => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const [search, setSearch] = useState('');
  const [ordered] = useState(orderedCurrencies);
  const [filteredCurrencies, setFilteredCurrencies] = useState(ordered);
  // O6: the device's currency, when zero lists it, is already picked.
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencySelection | null>(() => {
    const device = getDeviceCurrencyCode();
    return ordered.find(currency => currency.code === device) ?? null;
  });
  const userId = useAppSelector(selectUserId);

  // Guards a double-tap on Continue, which would otherwise create two currency
  // rows before the stack swaps away from onboarding.
  const isSubmittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // F10: Continue sits where "Pick your categories" has its own, and the device currency is already
  // picked, so the second tap of a fast double tap there landed here while this step slid in and
  // finished onboarding. Continue counts only once the step has opened.
  const navigation = useNavigation<NativeStackNavigationProp<OnboardingStackParamList, 'ChooseCurrencyScreen'>>();
  const openedRef = useRef(false);
  useEffect(() => {
    const open = () => {
      openedRef.current = true;
    };
    const unsubscribe = navigation.addListener('transitionEnd', e => {
      if (!e.data.closing) {
        open();
      }
    });
    const fallback = setTimeout(open, OPEN_FALLBACK_MS);
    return () => {
      unsubscribe();
      clearTimeout(fallback);
    };
  }, [navigation]);

  const handleCurrencySubmit = useCallback(async () => {
    if (!selectedCurrency || isSubmittingRef.current || !openedRef.current) {
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    try {
      await createCurrency(selectedCurrency.code, selectedCurrency.symbol, selectedCurrency.name, userId);

      isOnboardedPreference.set(true);
    } catch (error) {
      appendErrorLog(error, false);
      // Let the user retry rather than stranding them pre-onboarding — and say so.
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      await showAlert({type: 'error', message: t('onboarding.saveFailed')});
    }
  }, [selectedCurrency, userId, showAlert, t]);

  const handleSearch = useCallback(
    (text: string) => {
      setSearch(text);
      setFilteredCurrencies(filterCurrencies(ordered, text));
    },
    [ordered],
  );

  const handleCurrencySelect = useCallback((currency: CurrencySelection) => {
    setSelectedCurrency(currency);
    // Picking a currency ends the search; closing the keyboard reveals the
    // Continue button it would otherwise cover (the grid keeps taps while the
    // keyboard is open, so this tap selects on the first try — S6, v2.7.1).
    Keyboard.dismiss();
  }, []);

  return {
    colors,
    search,
    filteredCurrencies,
    selectedCurrency,
    isSubmitting,
    handleCurrencySubmit,
    handleSearch,
    handleCurrencySelect,
  };
};
