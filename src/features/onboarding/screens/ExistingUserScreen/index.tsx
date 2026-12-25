import {ActivityIndicator, TouchableOpacity, View} from 'react-native';
import React, {memo, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {usePreventRemove} from '@react-navigation/native';
import {OnboardingStep} from '../../components/OnboardingStep';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Icon} from '../../../../ui/atoms/Icons';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {useExistingUser} from './useExistingUser';
import {gs} from '../../../../ui/globalStyles';
import {logRejection} from '../../../../platform/errorLog';
import {goBack} from '../../../../platform/navigationUtils';
import type {ThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useProFeature} from '../../../../ui/hooks/useProFeature';
import {formatNumber} from '../../../../platform/numberFormat';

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
          return <ActivityIndicator size="small" color={colors.positive} />;
        case 'done':
          return <Icon name="check-circle" size={18} color={colors.positive} />;
        case 'error':
          return <Icon name="x-circle" size={18} color={colors.error} />;
        default:
          return <Icon name="circle" size={18} color={colors.secondaryAccent} />;
      }
    }, [status, colors]);

    // Grouped the reader's way ("20,005"), as the kept-data dialog (A-480, I-450).
    const shownCount = status === 'done' && count !== undefined && count > 0 ? formatNumber(count) : undefined;

    return (
      // One stop that says the name and its count ("Categories, 4"), as a figure line does: apart,
      // TalkBack and VoiceOver stopped on the bare number (E-004).
      <View
        accessible
        accessibilityLabel={[label, shownCount].filter(Boolean).join(', ')}
        style={[gs.rowCenter, gs.py10, gs.borderBottom05, {borderBottomColor: colors.secondaryAccent}]}>
        {statusIcon}
        <PrimaryText
          token="meta"
          style={[gs.ml12, gs.flex1]}
          color={status === 'done' ? colors.primaryText : colors.secondaryText}>
          {label}
        </PrimaryText>
        {shownCount !== undefined && (
          <PrimaryText token="meta" color={colors.secondaryText} variant="number">
            {shownCount}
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
    uploadError,
    reUpload,
    handleContinue,
    isSyncing,
    isOpening,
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

  // S-012: "Open backup" stays in sight above the pinned Continue while the passphrase is typed.
  const openBackupRow = useRef<React.ComponentRef<typeof View>>(null);

  const showSyncProgress = isSyncing || isSyncComplete;
  // Busy from the moment a picked file comes back (or its passphrase is tried) until it is restored or
  // refused: a back meanwhile left the screen while the restore ran on unseen (ONB-014).
  const busy = isOpening || unlocking || isSyncing;
  const held = busy || isSyncComplete;
  // The on-screen back is hidden then; Android back and iOS swipe-back must not leave either (F02):
  // the restore is under way or written, and the way on is Continue.
  usePreventRemove(held, () => undefined);

  return (
    <OnboardingStep
      title={t('existingUser.heading')}
      subtitle={t('existingUser.chooseLead')}
      // Not while a restore is writing, nor once it has: the way on is Continue.
      onBack={held ? undefined : () => goBack()}
      keepInSight={openBackupRow}
      footer={
        <View>
          {syncError ? (
            <View style={[gs.rowCenter, gs.mb10]}>
              <Icon name="x-circle" size={16} color={colors.error} />
              <PrimaryText token="meta" color={colors.error} style={[gs.ml8, gs.flex1]}>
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
      }>
      <TouchableOpacity
        onPress={importData}
        disabled={busy}
        // No accessibilityState: TouchableOpacity reports `disabled` itself, and an explicit
        // `busy` made TalkBack read the whole button as "busy" after the sync had ended.
        accessibilityRole="button"
        activeOpacity={0.7}
        style={[gs.py12, gs.px14, gs.rounded12, gs.rowCenter, {backgroundColor: colors.containerColor}]}>
        <View
          style={[
            gs.size40,
            gs.roundedFull,
            gs.center,
            gs.mr10,
            {backgroundColor: isSyncComplete ? colors.positiveFill : colors.secondaryAccent},
          ]}>
          {busy ? (
            <ActivityIndicator size="small" color={colors.positive} />
          ) : isSyncComplete ? (
            <Icon name="check" size={20} color={colors.onPositiveFill} />
          ) : (
            // A locked file waits: the card says so, it does not ask for a file (S-001).
            <Icon name={needsPassphrase ? 'lock' : 'upload'} size={20} color={colors.secondaryText} />
          )}
        </View>
        <View style={gs.flex1}>
          {fileName ? (
            <>
              <PrimaryText token="meta" weight="medium" numberOfLines={1}>
                {fileName}
              </PrimaryText>
              {/* A restore that failed while writing is not still "Restoring…" (B127). */}
              <PrimaryText
                token="meta"
                color={isSyncComplete ? colors.positive : syncError ? colors.error : colors.secondaryText}>
                {isSyncComplete
                  ? t('existingUser.restored')
                  : syncError
                    ? t('existingUser.syncError')
                    : t('existingUser.restoring')}
              </PrimaryText>
            </>
          ) : (
            <>
              <PrimaryText token="meta" weight="medium">
                {/* A refusal is said under the card (F03); the title keeps asking for a file. */}
                {uploadError === null
                  ? uploadMessage
                  : needsPassphrase
                    ? t('existingUser.enterPassphrase')
                    : t('existingUser.chooseFile')}
              </PrimaryText>
              {/* Not under the locked message either (S-001): one button read as two orders. The card
                  still opens the picker (B126), and "Choose another file" says so below. */}
              {isOpening || needsPassphrase ? null : (
                <PrimaryText token="meta" color={colors.secondaryText}>
                  {t('existingUser.tapToSelect')}
                </PrimaryText>
              )}
            </>
          )}
        </View>
      </TouchableOpacity>

      {/* While a locked file waits, the refusal is its passphrase's: said under that field (S-001). */}
      {uploadError !== null && !needsPassphrase && (
        <View style={[gs.rowCenter, gs.mt10]}>
          <Icon name="x-circle" size={16} color={colors.error} />
          <PrimaryText token="meta" color={colors.error} style={[gs.ml8, gs.flex1]} accessibilityLiveRegion="polite">
            {uploadError}
          </PrimaryText>
        </View>
      )}

      {/* O4: plain links in ink, not in the orange of a warning. */}
      {fileName && !isSyncing && (
        <View style={[gs.mt10, gs.selfStart]}>
          <PrimaryButton
            onPress={() => logRejection(reUpload())}
            colors={colors}
            buttonTitle={t('existingUser.chooseDifferent')}
            variant="ghost"
            fullWidth={false}
          />
        </View>
      )}

      {/* 3.0 (P10): an encrypted automatic backup asks for its passphrase before anything is restored. */}
      {needsPassphrase ? (
        <View style={gs.mt20}>
          {/* The card says why while it has no file to name; with an earlier restore on it, this does (B129). */}
          {fileName ? (
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb10}>
              {t('existingUser.enterPassphrase')}
            </PrimaryText>
          ) : null}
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
            externalError={uploadError ?? undefined}
          />
          <View ref={openBackupRow} style={gs.mt15} testID="open-backup-row">
            <PrimaryButton
              onPress={() => logRejection(unlock(passphrase))}
              colors={colors}
              buttonTitle={t('existingUser.unlock')}
              disabled={passphrase.length === 0 || unlocking}
              loading={unlocking}
            />
          </View>
          <View style={[gs.mt10, gs.selfStart]}>
            <PrimaryButton
              onPress={() => {
                setPassphrase('');
                cancelUnlock();
              }}
              colors={colors}
              buttonTitle={t('existingUser.chooseAnother')}
              variant="ghost"
              disabled={unlocking}
              fullWidth={false}
            />
          </View>
        </View>
      ) : null}

      {showSyncProgress && (
        <View style={gs.mt30}>
          <PrimaryText
            token="body"
            weight="semibold"
            color={isSyncComplete ? colors.positive : colors.primaryText}
            style={gs.mb10}>
            {isSyncComplete ? t('existingUser.allDone') : t('existingUser.restoring')}
          </PrimaryText>

          <SyncStatusItem label={t('existingUser.syncProfile')} status={syncStatus.user} colors={colors} />
          <SyncStatusItem
            label={t('existingUser.syncCategories')}
            status={syncStatus.categories}
            count={syncStats.categories}
            colors={colors}
          />
          <SyncStatusItem
            label={t('existingUser.restoreSpent')}
            status={syncStatus.expenses}
            count={syncStats.expenses}
            colors={colors}
          />
          <SyncStatusItem
            label={t('existingUser.restorePeople')}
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
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt10}>
              {t('existingUser.recoveredEntries', {count: syncStats.autoCreated})}
            </PrimaryText>
          )}
          {/* Free shows no accounts, moves or repeating entries: nor the notes about them (B125). */}
          {hasAccounts && isSyncComplete && syncStats.autoCreatedAccounts > 0 && (
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt10}>
              {t('existingUser.recoveredAccounts', {count: syncStats.autoCreatedAccounts})}
            </PrimaryText>
          )}
          {hasAccounts && isSyncComplete && syncStats.reassignedToDefaultAccount > 0 && (
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt10}>
              {t('existingUser.reassignedEntries', {count: syncStats.reassignedToDefaultAccount})}
            </PrimaryText>
          )}
          {isSyncComplete && syncStats.rejectedRefunds > 0 && (
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt10}>
              {t('existingUser.leftOutRefunds', {count: syncStats.rejectedRefunds})}
            </PrimaryText>
          )}
          {hasAccounts && isSyncComplete && syncStats.rejectedTransfers > 0 && (
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt10}>
              {t('existingUser.leftOutTransfers', {count: syncStats.rejectedTransfers})}
            </PrimaryText>
          )}
          {hasRecurring && isSyncComplete && syncStats.rejectedRules > 0 && (
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt10}>
              {t('existingUser.leftOutRules', {count: syncStats.rejectedRules})}
            </PrimaryText>
          )}
          {isSyncComplete && syncStats.rejectedBudgets > 0 && (
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt10}>
              {t('existingUser.leftOutBudgets', {count: syncStats.rejectedBudgets})}
            </PrimaryText>
          )}
          {isSyncComplete && syncStats.madeByRules > 0 && (
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt10}>
              {t('existingUser.madeByRules', {count: syncStats.madeByRules})}
            </PrimaryText>
          )}
        </View>
      )}
    </OnboardingStep>
  );
};
