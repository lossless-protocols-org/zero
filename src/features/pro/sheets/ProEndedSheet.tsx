import React, {useCallback} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {ScrollView, SheetManager, type SheetProps} from 'react-native-actions-sheet';
import {logRejection} from '../../../platform/errorLog';
import {CustomBottomSheet} from '../../../ui/molecules/CustomBottomSheet';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {gs} from '../../../ui/globalStyles';
import {useEntitlement} from '../../../ui/hooks/useEntitlement';
import {useProStatus} from '../../../ui/hooks/useProStatus';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {usePreference} from '../../../ui/hooks/usePreference';
import {autoBackupLastAtPreference, autoBackupOnPreference} from '../../../platform/backupPreferences';
import {formatDisplayDate} from '../../../platform/dateFormat';
import {DEFAULT_MONTH_START_DAY} from '../../../domain/period';
import {getStoredMonthStartDay, monthKeyNow} from '../../../pro/monthStart';
import {useAppSelector} from '../../../store/hooks';
import {selectCurrentBudget} from '../../../store/slices/budgetDataSlice';
import {useProEndedFacts} from '../hooks/useProEndedFacts';

/**
 * Said once when Pro ends (3.0, entitlement design §6): what stopped, and
 * that nothing was lost. Every figure that reads differently without Pro is
 * named, each line only when it applies to this user (launch item A-06): a
 * figure that looks right and is no longer whole must not change in silence. No countdown and no second prompt; Resume opens the
 * upgrade sheet, OK closes this for good for this ending.
 */
export const ProEndedSheet: React.FC<SheetProps<'pro-ended-sheet'>> = ({sheetId}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  // Pro is off and can come back by itself once the store has its payment: not "ended" yet. Resume
  // opens the upgrade sheet, which leads to the store's page for a plan on hold.
  const entitlement = useEntitlement();
  const onHold = entitlement.state === 'onHold';
  const status = useProStatus(entitlement);
  // P10: someone who relied on automatic backup must hear that it stopped too.
  const autoBackupWasOn = usePreference(autoBackupOnPreference);
  const lastBackupAt = usePreference(autoBackupLastAtPreference);
  // P11: someone whose month ran payday to payday must hear that it is the calendar month again.
  const monthStartDay = getStoredMonthStartDay();
  const facts = useProEndedFacts();
  // The budget in force this month, as Home's meter reads it: the bills line is about that meter.
  const hasBudget = useAppSelector(state => selectCurrentBudget(state, monthKeyNow())) !== null;
  const close = useCallback(() => SheetManager.hide(sheetId), [sheetId]);
  const resume = useCallback(async () => {
    await close();
    void SheetManager.show('upgrade-sheet');
  }, [close]);

  return (
    <CustomBottomSheet
      sheetId={sheetId}
      header={{
        title: t(onHold ? 'pro.onHoldTitle' : 'pro.endedTitle'),
        showCloseButton: true,
        onClosePress: () => logRejection(close()),
      }}
      gestureEnabled>
      <View testID="pro-ended-sheet" style={[gs.flexShrink, gs.pb10]}>
        {/* Fix run 2026-12-13 (as F106): with every line shown at a large text size the buttons fell
            below the sheet. The lines scroll in the sheet's own ScrollView and give way; Resume and OK
            sit under them, outside the scroll, so they stay in reach above the inset the sheet pads. */}
        <ScrollView testID="pro-ended-body" style={gs.flexShrink} showsVerticalScrollIndicator={false}>
          <View style={[gs.px20, gs.pt5, gs.gap12]}>
            {onHold ? <PrimaryText token="body">{status}</PrimaryText> : null}
            <PrimaryText token="body">{t('pro.endedBody')}</PrimaryText>
            {facts.recurring > 0 ? (
              <PrimaryText token="body">{t('pro.endedRecurring', {count: facts.recurring})}</PrimaryText>
            ) : null}
            {facts.billsLeftBudget && hasBudget ? <PrimaryText token="body">{t('pro.endedBudget')}</PrimaryText> : null}
            {facts.hiddenAccounts > 0 ? (
              <PrimaryText token="body">{t('pro.endedAccounts', {count: facts.hiddenAccounts})}</PrimaryText>
            ) : null}
            {facts.owedLeftDebts ? <PrimaryText token="body">{t('pro.endedOwed')}</PrimaryText> : null}
            {facts.incomeFolded ? <PrimaryText token="body">{t('pro.endedIncomeCategories')}</PrimaryText> : null}
            {monthStartDay !== DEFAULT_MONTH_START_DAY ? (
              <PrimaryText token="body">{t('pro.endedMonthStart', {day: monthStartDay})}</PrimaryText>
            ) : null}
            {autoBackupWasOn ? (
              <PrimaryText token="body">
                {lastBackupAt > 0
                  ? t('pro.endedAutoBackupLast', {when: formatDisplayDate(lastBackupAt, 'dateTime')})
                  : t('pro.endedAutoBackup')}
              </PrimaryText>
            ) : null}
          </View>
        </ScrollView>
        <View style={[gs.px20, gs.gap12, gs.mt12]}>
          <PrimaryButton onPress={() => logRejection(resume())} colors={colors} buttonTitle={t('pro.resume')} />
          <PrimaryButton
            onPress={() => logRejection(close())}
            colors={colors}
            buttonTitle={t('common.ok')}
            variant="ghost"
          />
        </View>
      </View>
    </CustomBottomSheet>
  );
};
