import React from 'react';
import {useTranslation} from 'react-i18next';
import {logRejection} from '../../../platform/errorLog';
import type {ExportOutcome} from '../../../data/backup/export/exportFiles';
import {useProRows} from '../hooks/useProRows';
import {SettingsRow} from './SettingsRow';
import {SettingsSection} from './SettingsSection';

/**
 * Settings → zero Pro (3.0). The first row is the upgrade entry: no badge,
 * no banner, and its subtitle says where the purchase stands rather than
 * selling. The only other standing way in is the icon in each tab's bar
 * (ProEntryButton, owner 2026-12-25), which opens the same sheet.
 */
export const ProSection: React.FC<{
  /** The JSON backup, offered before "Remove Pro data" removes anything (ZERO_3.0_ENTITLEMENT.md §6). */
  exportData: () => Promise<ExportOutcome>;
}> = ({exportData}) => {
  const {t} = useTranslation();
  const pro = useProRows();
  return (
    <SettingsSection title={t('settings.sectionPro')}>
      {/* B-32: the status can be an instruction ("Payment problem. Update your payment method…"): read to the end. */}
      <SettingsRow
        icon="sparkles"
        label={t('pro.title')}
        subtitle={pro.status}
        subtitleWraps
        onPress={pro.openUpgrade}
      />
      {pro.showManage ? (
        <SettingsRow
          icon="credit-card"
          label={t('pro.manage')}
          subtitle={t('pro.manageSubtitle')}
          onPress={() => logRejection(pro.manageSubscription())}
        />
      ) : null}
      {/* Always there, Pro on or not (canvas a-settings: the status line, such as "Active · Yearly", then Restore purchases). */}
      <SettingsRow
        icon="rotate-ccw"
        label={t('pro.restore')}
        subtitle={pro.restoring ? t('pro.loading') : undefined}
        onPress={pro.restoring ? undefined : () => logRejection(pro.restore())}
      />
      {pro.keptCount > 0 ? (
        <SettingsRow
          icon="archive"
          label={t('pro.keptTitle')}
          subtitle={t('pro.keptSubtitle', {count: pro.keptCount})}
          onPress={() => logRejection(pro.explainKept())}
        />
      ) : null}
      {pro.keptCount > 0 ? (
        <SettingsRow
          icon="trash-2"
          label={t('pro.keptRemove')}
          onPress={() => logRejection(pro.removeKept(exportData))}
          destructive
        />
      ) : null}
    </SettingsSection>
  );
};
