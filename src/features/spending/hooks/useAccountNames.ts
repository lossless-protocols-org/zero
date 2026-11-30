import {useCallback, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {getAccounts} from '../../../data/services/accountService';
import type {WatchedTable} from '../../../data/services/tableChanges';
import {displayAccountName} from '../../../i18n/displayNames';
import {appendErrorLog} from '../../../platform/errorLog';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {useProFeature} from '../../../ui/hooks/useProFeature';

const TABLES: readonly WatchedTable[] = ['accounts'];
const NONE: ReadonlyMap<string, string> = new Map();

/**
 * Every account's name by id, for a row's "Category · Account" line
 * (canvas 2026-11-21: boards a-home, a-day, a-catdetail). Pro only: the free
 * app has no accounts surface, so its rows say the category alone.
 */
export const useAccountNames = (): ReadonlyMap<string, string> => {
  const {t} = useTranslation();
  const pro = useProFeature('accounts');
  const userId = useAppSelector(selectUserId);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(NONE);
  const request = useRef(0);

  const read = useCallback(() => {
    if (!pro || !userId) {
      return;
    }
    const mine = ++request.current;
    getAccounts(userId)
      .then(accounts => {
        if (mine === request.current) {
          setNames(new Map(accounts.map(account => [account.id, displayAccountName(account.name, t)])));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
  }, [pro, userId, t]);
  useFreshWhileFocused(read, TABLES);

  return pro ? names : NONE;
};
