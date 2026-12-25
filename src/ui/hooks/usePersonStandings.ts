import {useMemo} from 'react';
import {useAppSelector} from '../../store/hooks';
import {selectAllDebts} from '../../store/slices/debtDataSlice';
import {isBorrowType} from '../../domain/debtType';
import {personStandingsOf, type PersonStanding} from '../../domain/accounts';
import {toMoneyUnits} from '../../domain/money';
import {toDayKey, todayIsoDay} from '../../domain/dates';

/**
 * Every person's standing today, by debtor id, from the store's debts
 * (NEW-17): the one people source of Debts and Net worth, so both screens'
 * Owed are the same sum. The caller loads the debts (fetchAllDebts).
 */
export const usePersonStandings = (): ReadonlyMap<string, PersonStanding> => {
  const debts = useAppSelector(selectAllDebts);
  const today = todayIsoDay();
  return useMemo(
    () =>
      personStandingsOf(
        debts.map(debt => ({
          debtorId: debt.debtorId,
          units: toMoneyUnits(debt.amount),
          borrow: isBorrowType(debt.type),
          day: toDayKey(debt.date),
        })),
        today,
      ),
    [debts, today],
  );
};
