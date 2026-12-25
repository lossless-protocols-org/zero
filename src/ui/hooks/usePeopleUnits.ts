import {useCallback, useMemo} from 'react';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {fetchDebtors, selectDebtorData} from '../../store/slices/debtorDataSlice';
import {fetchAllDebts} from '../../store/slices/debtDataSlice';
import {useFreshWhileFocused} from './useFreshWhileFocused';
import {usePersonStandings} from './usePersonStandings';

/**
 * Each person's balance today in units (above zero they owe you), read
 * while the screen is focused, from the one people source Debts reads
 * (NEW-17). Net worth's Owed and Money's Held/Owed bar both count people
 * through this, so their figures are the same sum (P5-J2).
 */
export const usePeopleUnits = (): readonly number[] => {
  const dispatch = useAppDispatch();
  const debtors = useAppSelector(selectDebtorData);
  const standings = usePersonStandings();
  useFreshWhileFocused(
    useCallback(() => {
      void dispatch(fetchDebtors());
      void dispatch(fetchAllDebts());
    }, [dispatch]),
    ['debts', 'debtors'],
  );
  return useMemo(() => debtors.map(debtor => standings.get(String(debtor.id))?.units ?? 0), [debtors, standings]);
};
