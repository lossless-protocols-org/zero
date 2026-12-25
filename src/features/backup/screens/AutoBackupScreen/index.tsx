import React, {useState} from 'react';
import {Platform, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {ParseKeys} from 'i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {ChoiceChips} from '../../../../ui/molecules/ChoiceChips';
import {ListSection} from '../../../../ui/molecules/ListSection';
import {Row} from '../../../../ui/molecules/Row';
import {Icon} from '../../../../ui/atoms/Icons';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {goBack, navigate} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {KEEP_DAYS_CHOICES, type BackupStatus} from '../../../../platform/backupPreferences';
import type {FolderState} from '../../../../data/backup/vault';
import {gs} from '../../../../ui/globalStyles';
import {useAutoBackup} from '../../hooks/useAutoBackup';
import {PassphraseFields} from '../../components/PassphraseFields';
import {passphraseProblem} from '../../lib/passphrase';

const VOLUME_LABEL: Record<string, ParseKeys> = {
  phone: 'autoBackup.volumePhone',
  sdCard: 'autoBackup.volumeSdCard',
  device: 'autoBackup.volumeDevice',
  icloud: 'autoBackup.volumeIcloud',
};

const PROBLEM: Partial<Record<BackupStatus, ParseKeys>> = {
  folderLost: 'autoBackup.statusFolderLost',
  noKey: 'autoBackup.statusNoKey',
  failed: 'autoBackup.statusFailed',
};

/**
 * Automatic backup (3.0, plan P10; Pro; UX revamp v2). Off: what it is in
 * one line of plain facts, then a folder and a passphrase, with the one thing that
 * cannot be undone said outright and ticked before it turns on. On: a status
 * that says the good news plainly, or the problem with its fix beside it;
 * then the settings as rows. The files stay in the folder whatever happens here.
 */
export const AutoBackupScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const backup = useAutoBackup();
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  // The one place the app slows the user down on purpose: a lost passphrase loses every backup.
  const [written, setWritten] = useState(false);
  const folderText = (folder: FolderState): string =>
    folder.state === 'none'
      ? ''
      : [VOLUME_LABEL[folder.volume] ? t(VOLUME_LABEL[folder.volume] as ParseKeys) : '', folder.path]
          .filter(Boolean)
          .join(' · ');
  const problem = backup.on
    ? backup.folder.state === 'lost'
      ? PROBLEM.folderLost
      : PROBLEM[backup.status]
    : undefined;
  const card = [gs.p15, gs.rounded12, gs.mb15, {backgroundColor: colors.containerColor}];
  const busy = backup.busy !== 'none';
  const problemText = problem ? t(problem) : '';
  // The fix sits with the problem: a lost folder is chosen again, a lost key is set again.
  const fix =
    !backup.on || !problem
      ? null
      : backup.folder.state === 'lost'
        ? {title: t('autoBackup.chooseAgain'), onPress: () => logRejection(backup.chooseFolder())}
        : backup.status === 'noKey'
          ? {title: t('autoBackup.setAgain'), onPress: () => navigate('BackupPassphraseScreen')}
          : {title: t('autoBackup.backUpNow'), onPress: () => logRejection(backup.backUp())};
  const setupBlocked =
    backup.folder.state !== 'ok'
      ? t('autoBackup.needFolder')
      : passphraseProblem(first, second) === null && !written
        ? t('autoBackup.needWritten')
        : '';

  return (
    <PrimaryView colors={colors}>
      <AppBar variant="pushed" title={t('autoBackup.title')} onBack={goBack} />
      {/* F24: the keyboard-aware form scroll, so "Passphrase again" is never left under the keyboard. */}
      <FormScroll contentStyle={gs.pb80}>
        {backup.on ? (
          <>
            <View style={card} accessibilityLiveRegion="polite">
              <View style={[gs.rowCenter, gs.gap10]}>
                <View
                  style={[
                    gs.size36,
                    gs.center,
                    gs.rounded10,
                    {backgroundColor: problem ? colors.iconContainer : colors.positiveFill},
                  ]}>
                  <Icon
                    name={problem ? 'alert-circle' : 'check'}
                    size={18}
                    color={problem ? colors.attention : colors.onPositiveFill}
                  />
                </View>
                <View style={gs.flex1}>
                  <PrimaryText token="body" weight="semibold">
                    {backup.lastAt > 0
                      ? t('autoBackup.backedUpAt', {when: formatDisplayDate(backup.lastAt, 'dateTime')})
                      : t('autoBackup.never')}
                  </PrimaryText>
                  {backup.folder.state === 'ok' ? (
                    <PrimaryText token="meta" color={colors.secondaryText}>
                      {t('autoBackup.filesCount', {count: backup.folder.files})}
                    </PrimaryText>
                  ) : null}
                </View>
              </View>
              {problem ? (
                <PrimaryText token="meta" style={gs.mt10}>
                  {problemText}
                </PrimaryText>
              ) : null}
              <View style={gs.mt10}>
                <PrimaryButton
                  onPress={fix ? fix.onPress : () => logRejection(backup.backUp())}
                  colors={colors}
                  buttonTitle={
                    fix ? fix.title : backup.busy === 'backup' ? t('autoBackup.backingUp') : t('autoBackup.backUpNow')
                  }
                  variant={problem ? 'primary' : 'outline'}
                  loading={backup.busy === 'backup' || backup.busy === 'folder'}
                  disabled={busy}
                />
              </View>
            </View>

            <ListSection title={t('autoBackup.settings')} style={gs.mb10}>
              <Row
                icon="folder-open"
                title={t('autoBackup.folderLabel')}
                subtitle={folderText(backup.folder)}
                value={t('autoBackup.change')}
                onPress={busy ? undefined : () => logRejection(backup.chooseFolder())}
              />
              <Row
                icon="lock"
                title={t('autoBackup.passphraseRow')}
                value={t('autoBackup.change')}
                onPress={busy ? undefined : () => navigate('BackupPassphraseScreen')}
              />
            </ListSection>

            <PrimaryText token="meta" color={colors.secondaryText} style={[gs.mb8, gs.mt10]}>
              {t('autoBackup.keepLabel')}
            </PrimaryText>
            <ChoiceChips
              choices={KEEP_DAYS_CHOICES.map(key => ({key, label: t('autoBackup.keepDays', {count: Number(key)})}))}
              value={backup.keep}
              onChange={backup.setKeep}
            />
            {/* P4-H11 (B5 §6): the explainers teach on the first views, then wait behind (i). */}
            <View style={gs.mb5}>
              <HintDisclosure id="autoBackup.whenHint" text={t('autoBackup.whenHint')} />
            </View>
            <View style={gs.mb5}>
              <HintDisclosure id="autoBackup.keepHint" text={t('autoBackup.keepHint')} />
            </View>
            {/* A backup on the phone it protects does not survive losing the phone. */}
            <View style={gs.mb20}>
              {backup.folder.state !== 'none' && backup.folder.volume === 'icloud' ? (
                <HintDisclosure id="autoBackup.icloudNote" text={t('autoBackup.icloudNote')} />
              ) : (
                <HintDisclosure id="autoBackup.samePhone" text={t('autoBackup.samePhone')} />
              )}
            </View>

            <ListSection>
              <Row
                icon="alert-circle"
                title={t('autoBackup.turnOff')}
                onPress={busy ? undefined : () => logRejection(backup.turnOff())}
                chevron={false}
              />
            </ListSection>
          </>
        ) : (
          <>
            <PrimaryText token="barTitle" weight="semibold" style={gs.mb5}>
              {t('autoBackup.intro')}
            </PrimaryText>
            {/* P5-B2: the three promises are one line, not three rows of title and subtitle. */}
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb20}>
              {t('autoBackup.facts')}
            </PrimaryText>

            <PrimaryText token="barTitle" weight="semibold" style={gs.mb5} accessibilityRole="header">
              {t('autoBackup.stepFolder')}
            </PrimaryText>
            <View style={gs.mb10}>
              <HintDisclosure
                id="autoBackup.folderHint"
                text={Platform.OS === 'ios' ? t('autoBackup.folderHintIos') : t('autoBackup.folderHintAndroid')}
              />
            </View>
            <View style={card}>
              {/* M-004: a folder deleted since it was chosen is not printed as chosen; it is said, with its fix. */}
              {backup.folder.state === 'ok' ? (
                <PrimaryText token="body" weight="medium" style={gs.mb10}>
                  {folderText(backup.folder)}
                </PrimaryText>
              ) : backup.folder.state === 'lost' ? (
                <PrimaryText token="meta" style={gs.mb10} accessibilityLiveRegion="polite">
                  {t('autoBackup.statusFolderLost')}
                </PrimaryText>
              ) : null}
              <PrimaryButton
                onPress={() => logRejection(backup.chooseFolder())}
                colors={colors}
                buttonTitle={
                  backup.folder.state === 'none'
                    ? t('autoBackup.chooseFolder')
                    : backup.folder.state === 'lost'
                      ? t('autoBackup.chooseAgain')
                      : t('autoBackup.changeFolder')
                }
                variant={backup.folder.state === 'ok' ? 'outline' : undefined}
                loading={backup.busy === 'folder'}
                disabled={busy}
              />
            </View>

            <PrimaryText token="barTitle" weight="semibold" style={gs.mb5} accessibilityRole="header">
              {t('autoBackup.stepPassphrase')}
            </PrimaryText>
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb10}>
              {t('autoBackup.passphraseHint')}
            </PrimaryText>
            <PassphraseFields first={first} setFirst={setFirst} second={second} setSecond={setSecond} disabled={busy} />
            <View style={card}>
              <View style={[gs.row, gs.gap10]}>
                <Icon name="key" size={18} color={colors.attention} />
                <View style={gs.flex1}>
                  <PrimaryText token="body" weight="semibold">
                    {t('autoBackup.onlyThisOpens')}
                  </PrimaryText>
                  <PrimaryText token="meta" color={colors.secondaryText}>
                    {t('autoBackup.cannotReset')}
                  </PrimaryText>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setWritten(value => !value)}
                activeOpacity={0.6}
                accessibilityRole="checkbox"
                accessibilityState={{checked: written}}
                accessibilityLabel={t('autoBackup.writtenDown')}
                style={[gs.minTouch, gs.rowCenter, gs.gap10, gs.mt8]}>
                <View
                  style={[
                    gs.size24,
                    gs.center,
                    gs.rounded5,
                    gs.border2,
                    {borderColor: colors.primaryText},
                    written && {backgroundColor: colors.primaryText},
                  ]}>
                  {written ? <Icon name="check" size={16} color={colors.onInk} /> : null}
                </View>
                <PrimaryText token="body" weight="medium">
                  {t('autoBackup.writtenDown')}
                </PrimaryText>
              </TouchableOpacity>
            </View>
            <PrimaryButton
              onPress={() => logRejection(backup.turnOn(first))}
              colors={colors}
              buttonTitle={backup.busy === 'setup' ? t('autoBackup.settingUp') : t('autoBackup.turnOn')}
              loading={backup.busy === 'setup'}
              disabled={backup.folder.state !== 'ok' || passphraseProblem(first, second) !== null || !written || busy}
            />
            {setupBlocked ? (
              <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt8} accessibilityLiveRegion="polite">
                {setupBlocked}
              </PrimaryText>
            ) : null}
          </>
        )}
      </FormScroll>
    </PrimaryView>
  );
};
