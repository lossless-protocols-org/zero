import {ActivityIndicator, TouchableOpacity, View} from 'react-native';
import React, {memo, useEffect, useMemo, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Icon} from '../../../../ui/atoms/Icons';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {useExistingUser} from './useExistingUser';
import {gs} from '../../../../ui/globalStyles';
import {logRejection} from '../../../../platform/errorLog';
import type {ThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useProFeature} from '../../../../ui/hooks/useProFeature';

const SyncStatusItem = memo(
  ({
    label,
    status,
    count,
    colors,
  }: {
    label: string;
    status: 'pending' | 'syncing' | 'done' | 'error';
    count?: number;
    colors: ThemeColors;
  }) => {
    const statusIcon = useMemo(() => {
      switch (status) {
        case 'syncing':
          return <ActivityIndicator size="small" color={colors.accentGreen} />;
        case 'done':
          return <Icon name="check-circle" size={18} color={colors.accentGreen} />;
        case 'error':
          return <Icon name="x-circle" size={18} color={colors.accentRed} />;
        default:
          return <Icon name="circle" size={18} color={colors.secondaryAccent} />;
      }
    }, [status, colors]);

    return (
      <View style={[gs.rowCenter, gs.py10, gs.borderBottom05, {borderBottomColor: colors.secondaryAccent}]}>
        {statusIcon}
        <PrimaryText
          size={13}
          style={[gs.ml12, gs.flex1]}
          color={status === 'done' ? colors.primaryText : colors.secondaryText}>
          {label}
        </PrimaryText>
        {status === 'done' && count !== undefined && count > 0 && (
          <PrimaryText size={12} color={colors.secondaryText} variant="number">
            {count}
          </PrimaryText>
        )}
      </View>
    );
  },
);

export const ExistingUserScreen = () => {
  const {
    colors,
    importData,
    fileName,
    uploadMessage,
    reUpload,
    handleContinue,
    isSyncing,
    isSyncComplete,
    syncStatus,
    syncStats,
    syncError,
    needsPassphrase,
    unlocking,
    unlock,
    cancelUnlock,
  } = useExistingUser();
  const hasAccounts = useProFeature('accounts');
  const hasRecurring = useProFeature('recurring');
  const {t} = useTranslation();
  // Held here only while the file waits; never stored, never logged.
  const [passphrase, setPassphrase] = useState('');
  useEffect(() => {
    if (!needsPassphrase) {
      setPassphrase('');
    }
  }, [needsPassphrase]);

  const showSyncProgress = isSyncing || isSyncComplete;

  return (
    <PrimaryView colors={colors}>
      <FormScroll contentStyle={gs.justifyBetween}>
        <View>
          <View style={gs.pt10p}>
            <PrimaryText size={28} weight="bold">
              {t('existingUser.title')}
            </PrimaryText>
            <PrimaryText size={28} weight="bold">
              {t('existingUser.titleSuffix')}
            </PrimaryText>
          </View>

          <PrimaryText size={14} color={colors.secondaryText} style={gs.mt6}>
            {t('existingUser.subtitle')}
          </PrimaryText>

          <TouchableOpacity
            onPress={importData}
            disabled={isSyncing}
            // No accessibilityState: TouchableOpacity reports `disabled` itself, and an explicit
            // `busy` made TalkBack read the whole button as "busy" after the sync had ended.
            accessibilityRole="button"
            activeOpacity={0.7}
            style={[gs.mt30, gs.py12, gs.px14, gs.rounded12, gs.rowCenter, {backgroundColor: colors.containerColor}]}>
            <View
              style={[
                gs.size40,
                gs.roundedFull,
                gs.center,
                gs.mr10,
                {backgroundColor: isSyncComplete ? colors.accentGreen : colors.secondaryAccent},
              ]}>
              {isSyncing ? (
                <ActivityIndicator size="small" color={colors.accentGreen} />
              ) : isSyncComplete ? (
                <Icon name="check" size={20} color={colors.buttonText} />
              ) : (
                <Icon name="upload" size={20} color={colors.secondaryText} />
              )}
            </View>
            <View style={gs.flex1}>
              {fileName ? (
                <>
                  <PrimaryText size={13} weight="medium" numberOfLines={1}>
                    {fileName}
                  </PrimaryText>
                  <PrimaryText size={11} color={isSyncComplete ? colors.accentGreen : colors.secondaryText}>
                    {isSyncComplete ? t('existingUser.syncComplete') : t('existingUser.syncing')}
                  </PrimaryText>
                </>
              ) : (
                <>
                  <PrimaryText size={13} weight="medium">
                    {uploadMessage}
                  </PrimaryText>
                  <PrimaryText size={11} color={colors.secondaryText}>
                    {t('existingUser.tapToSelect')}
                  </PrimaryText>
                </>
              )}
            </View>
          </TouchableOpacity>

          {fileName && !isSyncing && (
            <TouchableOpacity
              onPress={reUpload}
              style={[gs.mt10, gs.minTouch, gs.justifyCenter]}
              accessibilityRole="button">
              <PrimaryText size={12} color={colors.accentOrange}>
                {t('existingUser.uploadDifferent')}
              </PrimaryText>
            </TouchableOpacity>
          )}

          {/* 3.0 (P10): an encrypted automatic backup asks for its passphrase before anything is restored. */}
          {needsPassphrase ? (
            <View style={gs.mt20}>
              <CustomInput
                colors={colors}
                input={passphrase}
                setInput={setPassphrase}
                placeholder={t('existingUser.passphraseLabel')}
                label={t('existingUser.passphraseLabel')}
                secureTextEntry
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={() => logRejection(unlock(passphrase))}
                disabled={unlocking}
              />
              <PrimaryButton
                onPress={() => logRejection(unlock(passphrase))}
                colors={colors}
                buttonTitle={t('existingUser.unlock')}
                disabled={passphrase.length === 0 || unlocking}
                loading={unlocking}
              />
              <TouchableOpacity
                onPress={() => {
                  setPassphrase('');
                  cancelUnlock();
                }}
                disabled={unlocking}
                style={[gs.mt10, gs.minTouch, gs.justifyCenter]}
                accessibilityRole="button">
                <PrimaryText size={12} color={colors.accentOrange}>
                  {t('existingUser.chooseAnother')}
                </PrimaryText>
              </TouchableOpacity>
            </View>
          ) : null}

          {showSyncProgress && (
            <View style={gs.mt30}>
              <PrimaryText
                size={14}
                weight="semibold"
                color={isSyncComplete ? colors.accentGreen : colors.primaryText}
                style={gs.mb10}>
                {isSyncComplete ? t('existingUser.allDone') : t('existingUser.syncingData')}
              </PrimaryText>

              <SyncStatusItem label={t('existingUser.syncProfile')} status={syncStatus.user} colors={colors} />
              <SyncStatusItem
                label={t('existingUser.syncCategories')}
                status={syncStatus.categories}
                count={syncStats.categories}
                colors={colors}
              />
              <SyncStatusItem
                label={t('existingUser.syncExpenses')}
                status={syncStatus.expenses}
                count={syncStats.expenses}
                colors={colors}
              />
              <SyncStatusItem
                label={t('existingUser.syncDebtors')}
                status={syncStatus.debtors}
                count={syncStats.debtors}
                colors={colors}
              />
              <SyncStatusItem
                label={t('existingUser.syncDebts')}
                status={syncStatus.debts}
                count={syncStats.debts}
                colors={colors}
              />
              <SyncStatusItem
                label={t('existingUser.syncBudgets')}
                status={syncStatus.budgets}
                count={syncStats.budgets}
                colors={colors}
              />
              <SyncStatusItem
                label={t('existingUser.syncIncomes')}
                status={syncStatus.incomes}
                count={syncStats.incomes}
                colors={colors}
              />
              <SyncStatusItem label={t('existingUser.syncCurrency')} status={syncStatus.currencies} colors={colors} />
              {/* Pro's rows, for Pro only: nothing Pro is shown to a free user (BAK-2). */}
              {hasAccounts && (
                <>
                  <SyncStatusItem
                    label={t('existingUser.syncAccounts')}
                    status={syncStatus.accounts}
                    count={syncStats.accounts}
                    colors={colors}
                  />
                  <SyncStatusItem
                    label={t('existingUser.syncTransfers')}
                    status={syncStatus.transfers}
                    count={syncStats.transfers}
                    colors={colors}
                  />
                  <SyncStatusItem
                    label={t('existingUser.syncCheckpoints')}
                    status={syncStatus.checkpoints}
                    count={syncStats.checkpoints}
                    colors={colors}
                  />
                </>
              )}
              {hasRecurring && (
                <SyncStatusItem
                  label={t('existingUser.syncRecurring')}
                  status={syncStatus.recurring}
                  count={syncStats.recurringRules}
                  colors={colors}
                />
              )}

              {isSyncComplete && syncStats.autoCreated > 0 && (
                <PrimaryText size={11} color={colors.secondaryText} style={gs.mt10}>
                  {t('existingUser.recoveredEntries', {count: syncStats.autoCreated})}
                </PrimaryText>
              )}
              {isSyncComplete && syncStats.autoCreatedAccounts > 0 && (
                <PrimaryText size={11} color={colors.secondaryText} style={gs.mt10}>
                  {t('existingUser.recoveredAccounts', {count: syncStats.autoCreatedAccounts})}
                </PrimaryText>
              )}
              {isSyncComplete && syncStats.reassignedToDefaultAccount > 0 && (
                <PrimaryText size={11} color={colors.secondaryText} style={gs.mt10}>
                  {t('existingUser.reassignedEntries', {count: syncStats.reassignedToDefaultAccount})}
                </PrimaryText>
              )}
              {isSyncComplete && syncStats.rejectedRefunds > 0 && (
                <PrimaryText size={11} color={colors.secondaryText} style={gs.mt10}>
                  {t('existingUser.leftOutRefunds', {count: syncStats.rejectedRefunds})}
                </PrimaryText>
              )}
              {isSyncComplete && syncStats.rejectedTransfers > 0 && (
                <PrimaryText size={11} color={colors.secondaryText} style={gs.mt10}>
                  {t('existingUser.leftOutTransfers', {count: syncStats.rejectedTransfers})}
                </PrimaryText>
              )}
              {isSyncComplete && syncStats.rejectedRules > 0 && (
                <PrimaryText size={11} color={colors.secondaryText} style={gs.mt10}>
                  {t('existingUser.leftOutRules', {count: syncStats.rejectedRules})}
                </PrimaryText>
              )}
            </View>
          )}
        </View>

        <View>
          {syncError ? (
            <View style={[gs.rowCenter, gs.mb10]}>
              <Icon name="x-circle" size={16} color={colors.accentRed} />
              <PrimaryText size={13} color={colors.accentRed} style={[gs.ml8, gs.flex1]}>
                {syncError}
              </PrimaryText>
            </View>
          ) : null}
          <PrimaryButton
            onPress={() => logRejection(handleContinue())}
            colors={colors}
            buttonTitle={t('common.continue')}
            disabled={!isSyncComplete}
          />
        </View>
      </FormScroll>
    </PrimaryView>
  );
};
