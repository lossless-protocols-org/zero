import {ScrollView, TouchableOpacity, View} from 'react-native';
import React, {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {Icon} from '../../../../ui/atoms/Icons';
import {goBack, navigate} from '../../../../platform/navigationUtils';
import {useSettings} from './useSettings';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {getWeekdayNames} from '../../../../platform/dateFormat';
import {WEEK_START_NAME_INDEX} from '../../../../platform/weekStart';
import {gs, hitSlop} from '../../../../ui/globalStyles';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {SettingsRow} from '../../components/SettingsRow';
import {SettingsSection} from '../../components/SettingsSection';
import {SettingsSwitch} from '../../components/SettingsSwitch';
import {ProSection} from '../../components/ProSection';
import {logRejection} from '../../../../platform/errorLog';
import {useExportFile} from './useExportFile';
import {useSettingsSheets} from './useSettingsSheets';
import {MigrationRetryCard} from './MigrationRetryCard';
import {ProSlot} from '../../../../ui/atoms/ProSlot';
import {useAutoBackupSummary} from '../../../../ui/hooks/useAutoBackupSummary';
import {useMonthStartSetting} from '../../hooks/useMonthStartSetting';

export const SettingsScreen = () => {
  const {t} = useTranslation();
  const settings = useSettings();
  const {appVersion, colors, userName, preferences, budget, links, data} = settings;
  const formatAmount = useFormatAmount();
  const {exportData, exportCsvFile} = useExportFile(data.onExportResult, data.requestStorageViaDialog);
  const {
    openBudgetSheet,
    openCurrencySheet,
    openNoiseFloor,
    openWeekStartPicker,
    openThemePicker,
    openNameSheet,
    openLanguagePicker,
  } = useSettingsSheets(settings);
  const autoBackup = useAutoBackupSummary();
  const monthStart = useMonthStartSetting();
  const weekStartLabel = getWeekdayNames()[WEEK_START_NAME_INDEX[preferences.weekStart.day]];

  const handleOpenDiagnostics = useCallback(() => {
    navigate('DiagnosticsScreen');
  }, []);

  // Deliberately NOT dismissKeyboardOnTouch: this screen has no text input
  // (name, currency and budget are all edited in sheets), and the wrapper it
  // adds swallows the touch responder before the ScrollView can have it — see
  // the note in PrimaryView.
  return (
    <PrimaryView colors={colors}>
      <DataErrorBanner domains={['budget', 'category', 'currency']} />
      <View style={[gs.rowCenter, gs.gap12, gs.mt5p]}>
        <TouchableOpacity
          onPress={() => goBack()}
          hitSlop={hitSlop}
          accessibilityRole="button"
          accessibilityLabel={t('common.goBack')}>
          <Icon name="arrow-left" size={22} color={colors.primaryText} />
        </TouchableOpacity>
        <PrimaryText size={22} weight="semibold" accessibilityRole="header">
          {t('settings.title')}
        </PrimaryText>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={gs.pb80}>
        <MigrationRetryCard onRetry={data.retryMigrations} />

        <ProSection exportData={exportData} />

        <SettingsSection title={t('settings.sectionPersonalization')}>
          <SettingsRow
            icon="sun-moon"
            label={t('settings.theme')}
            value={
              preferences.theme.mode === 'light'
                ? t('settings.themeLight')
                : preferences.theme.mode === 'dark'
                  ? t('settings.themeDark')
                  : t('settings.themeSystem')
            }
            onPress={openThemePicker}
          />
          <SettingsRow icon="user" label={t('settings.name')} value={userName} onPress={openNameSheet} />
          {/* The thesis: the currency is only how amounts are shown (canvas a-settings: "₹ INR"). */}
          <SettingsRow
            icon="banknote"
            label={t('settings.currency')}
            subtitle={t('settings.currencySubtitle')}
            value={[preferences.currency.symbol, preferences.currency.code].filter(Boolean).join(' ')}
            onPress={openCurrencySheet}
          />
          <SettingsRow
            icon="target"
            label={t('settings.budget')}
            // Names the month it edits: the one Home and Reports show, which may not be this month.
            subtitle={t('settings.budgetSubtitleMonth', {month: budget.rowMonth})}
            value={budget.current ? formatAmount(budget.current.amount) : undefined}
            onPress={openBudgetSheet}
          />
          <SettingsRow
            icon="globe"
            label={t('settings.language')}
            value={t('settings.currentLanguage')}
            onPress={openLanguagePicker}
          />
          <SettingsRow
            icon="calendar-days"
            label={t('settings.weekStart')}
            value={weekStartLabel}
            onPress={openWeekStartPicker}
          />
          {/* 3.0 (P11): the day the user's month starts on (salary day). Pro; without it months are calendar months. */}
          <ProSlot feature="monthStart">
            <SettingsRow
              icon="calendar"
              label={t('settings.monthStart')}
              value={monthStart.label}
              onPress={monthStart.open}
            />
          </ProSlot>
          {/* Issue #40: a stray swipe deleted a loan record. Off = edit/delete
              move behind a long-press menu on every list row. */}
          <SettingsRow
            icon="arrow-left-right"
            label={t('settings.swipeActions')}
            onPress={() => preferences.swipeActions.set(!preferences.swipeActions.enabled)}
            hideChevron
            valueNode={<SettingsSwitch on={preferences.swipeActions.enabled} />}
            accessibilityRole="switch"
            accessibilityState={{checked: preferences.swipeActions.enabled}}
          />
          {/* 2.8: off (the default) keeps amount fields a plain number keyboard. */}
          <SettingsRow
            icon="calculator"
            label={t('settings.calculator')}
            onPress={() => preferences.calculator.set(!preferences.calculator.enabled)}
            hideChevron
            valueNode={<SettingsSwitch on={preferences.calculator.enabled} />}
            accessibilityRole="switch"
            accessibilityState={{checked: preferences.calculator.enabled}}
          />
          {/* 2.8 widgets: off writes "••••" instead of every figure into the widget's storage. */}
          <SettingsRow
            icon="eye-off"
            label={t('settings.widgetAmounts')}
            onPress={() => preferences.widgetAmounts.set(!preferences.widgetAmounts.shown)}
            hideChevron
            valueNode={<SettingsSwitch on={preferences.widgetAmounts.shown} />}
            accessibilityRole="switch"
            accessibilityState={{checked: preferences.widgetAmounts.shown}}
          />
        </SettingsSection>

        <SettingsSection title={t('settings.sectionData')}>
          {/* 3.0 (P10): Pro's automatic encrypted backup. Restoring one is never gated (onboarding). */}
          <ProSlot feature="cloudBackup">
            <SettingsRow
              icon={autoBackup.problem ? 'shield-alert' : 'shield-check'}
              label={t('settings.autoBackup')}
              subtitle={autoBackup.text}
              onPress={() => navigate('AutoBackupScreen')}
            />
          </ProSlot>
          <SettingsRow icon="download" label={t('settings.exportData')} onPress={() => logRejection(exportData())} />
          <SettingsRow
            icon="file-spreadsheet"
            label={t('settings.exportCsv')}
            onPress={() => logRejection(exportCsvFile())}
          />
          <SettingsRow
            icon="trash-2"
            label={t('settings.deleteAllData')}
            onPress={() => logRejection(data.deleteAllData(exportData))}
            destructive
          />
        </SettingsSection>

        <SettingsSection title={t('settings.sectionAbout')}>
          <SettingsRow icon="bug" label={t('settings.reportBug')} onPress={links.reportBug} />
          <SettingsRow icon="message-circle" label={t('settings.community')} onPress={links.community} />
          <SettingsRow icon="star" label={t('settings.rateApp')} onPress={links.rateApp} />
          <SettingsRow icon="code" label={t('settings.sourceCode')} onPress={links.github} />
          <SettingsRow icon="activity" label={t('settings.diagnostics')} onPress={handleOpenDiagnostics} />
          <SettingsRow
            icon="wifi-off"
            label={t('settings.whatLeavesDevice')}
            subtitle={t('settings.whatLeavesDeviceSubtitle')}
            onPress={openNoiseFloor}
          />
          <SettingsRow icon="shield" label={t('settings.privacyPolicy')} onPress={links.privacyPolicy} />
          <SettingsRow icon="file-text" label={t('settings.termsAndConditions')} onPress={links.terms} />
          <SettingsRow icon="info" label={t('settings.version')} value={`v${appVersion}`} />
        </SettingsSection>

        <View style={[gs.mt20, gs.mb10, gs.center, gs.gap2]}>
          <PrimaryText size={11} color={colors.secondaryText}>
            {t('settings.footerTagline')}
          </PrimaryText>
          <PrimaryText size={11} color={colors.secondaryText}>
            {t('settings.footerMadeWith')}
          </PrimaryText>
        </View>
      </ScrollView>
    </PrimaryView>
  );
};
