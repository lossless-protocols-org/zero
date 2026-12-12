import {useCallback} from 'react';
import {useAppSelector} from '../../store/hooks';
import {selectCurrencyCode} from '../../store/slices/currencyDataSlice';
import {getCurrencyDecimals} from '../../platform/currencyLocale';
import {shownParts, type Parts} from '../../domain/positions';

/**
 * Above- and below-zero parts as the app's currency shows them, adding up to
 * the shown sum (FMT-005): pass them to the words, never the exact parts.
 */
export const useShownParts = (): ((parts: Parts) => Parts) => {
  const currencyCode = useAppSelector(selectCurrencyCode);
  return useCallback((parts: Parts) => shownParts(parts, getCurrencyDecimals(currencyCode)), [currencyCode]);
};
