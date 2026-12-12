import React, {useCallback} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useRoute} from '@react-navigation/native';
import {goBack, navigate} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {AddFab} from '../../../../ui/atoms/AddFab';
import {IconButton} from '../../../../ui/atoms/IconButton';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {AccountHead} from '../../../../ui/molecules/AccountHead';
import {Pill} from '../../../../ui/atoms/Pill';
import {AccountDetailList} from '../../../../ui/molecules/AccountDetailList';
import {isSettlementEntry} from '../../../../ui/molecules/AccountEntryRow';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {usePersonDetail} from '../../../../ui/hooks/usePersonDetail';
import type {AccountEntry} from '../../../../data/services/netWorthService';
import {useIndividualDebts, IndividualDebtsScreenRouteProp} from './useIndividualDebts';
import {gs} from '../../../../ui/globalStyles';

/** Thunk domains the person screen loads from. */
const PERSON_DOMAINS = ['debt', 'debtor', 'individualDebtor'];

/**
 * A person, without Pro (design audit 2026-12, D7): the same screen as Pro's
 * person (AccountScreen), from the same parts. The balance today with its
 * word, Settle up (the person's main action), editing and deleting the
 * person; the month so far and every row by day ("You lent ₹X", D6; no
 * account is named, Free shows none). A row opens Free's debt form; a
 * settlement is not edited, only deleted (D-M names a let-go one's pair).
 * There is no Move: moving money through an account is Pro's.
 */
export const IndividualDebtsScreen = () => {
  const route = useRoute<IndividualDebtsScreenRouteProp>();
  const {t} = useTranslation();
  const colors = useThemeColors();
  const {debtorName, debtorId, handleDeleteDebt, handleDeleteDebtor, handleSettle, handleUpdateDebtor} =
    useIndividualDebts(route);
  const {view, missing, canShowOlder, showOlder} = usePersonDetail(debtorId);

  const openEntry = useCallback(
    (entry: AccountEntry) => {
      if (isSettlementEntry(entry)) {
        logRejection(handleDeleteDebt(entry.id, true, entry.amount));
        return;
      }
      navigate('UpdateDebtScreen', {debtId: entry.id});
    },
    [handleDeleteDebt],
  );
  const onDeleteOf = useCallback(
    (entry: AccountEntry) => () => logRejection(handleDeleteDebt(entry.id, isSettlementEntry(entry), entry.amount)),
    [handleDeleteDebt],
  );

  return (
    <PrimaryView colors={colors} useBottomPadding={false}>
      <AppBar variant="pushed" title={view?.name ?? debtorName} onBack={goBack} />
      <DataErrorBanner domains={PERSON_DOMAINS} />
      {missing ? (
        <PrimaryText token="body" color={colors.secondaryText}>
          {t('common.recordMissing')}
        </PrimaryText>
      ) : null}
      {view ? (
        <View style={gs.flex1}>
          <AccountDetailList
            view={view}
            head={
              <AccountHead view={view}>
                {view.balance !== 0 ? (
                  <Pill label={t('debtsTab.settleUp')} icon="check" onPress={handleSettle} tone="primary" />
                ) : null}
                <IconButton icon="pencil" accessibilityLabel={t('debtor.editTitle')} onPress={handleUpdateDebtor} />
                <IconButton
                  icon="trash-2"
                  color={colors.danger}
                  accessibilityLabel={t('debtor.deleteOk')}
                  onPress={() => logRejection(handleDeleteDebtor())}
                />
              </AccountHead>
            }
            canShowOlder={canShowOlder}
            showOlder={showOlder}
            onOpen={openEntry}
            onDeleteOf={onDeleteOf}
            throughAccount={false}
            roomBelow
          />
        </View>
      ) : null}
      <AddFab
        kind="debt"
        onPress={() => navigate('AddDebtsScreen', {debtorId})}
        label={t('debts.addDebt')}
        colors={colors}
        aboveSafeArea
      />
    </PrimaryView>
  );
};
