import React from 'react';
import {TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {Icon} from './Icons';
import {PrimaryText} from './PrimaryText';
import {ProSlot} from './ProSlot';
import {useThemeColors} from '../hooks/useThemeColors';
import {useAutoBackupSummary} from '../hooks/useAutoBackupSummary';
import {gs} from '../globalStyles';

interface AutoBackupBannerProps {
  /** Opens the automatic backup's own screen, where the problem is said and fixed. */
  onPress: () => void;
}

const AutoBackupProblemLine: React.FC<AutoBackupBannerProps> = ({onPress}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const {problem} = useAutoBackupSummary();
  if (!problem) {
    return null;
  }
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityHint={t('autoBackup.homeBannerHint')}
      style={[
        gs.rowCenter,
        gs.gap10,
        gs.px14,
        gs.py10,
        gs.mt10,
        gs.rounded12,
        gs.border1,
        {backgroundColor: colors.containerColor, borderColor: colors.accentOrange},
      ]}>
      <Icon name="alert-triangle" size={16} color={colors.accentOrange} />
      <View style={gs.flex1}>
        <PrimaryText size={12} weight="semibold" color={colors.accentOrange}>
          {t('autoBackup.homeBanner')}
        </PrimaryText>
        <PrimaryText size={10} color={colors.secondaryText}>
          {t('autoBackup.homeBannerHint')}
        </PrimaryText>
      </View>
      <Icon name="chevron-right" size={14} color={colors.secondaryText} />
    </TouchableOpacity>
  );
};

/**
 * One quiet line where the user looks every day (audit 2026-11-29 M8): the
 * automatic backup's last attempt failed (no folder, no key, or a failed
 * write), which Settings alone used to say. The data-error banner's look.
 * Pro's (`cloudBackup`): without Pro nothing is written, and the last status
 * that stays on disk is not news.
 */
const AutoBackupBannerView: React.FC<AutoBackupBannerProps> = ({onPress}) => (
  <ProSlot feature="cloudBackup">
    <AutoBackupProblemLine onPress={onPress} />
  </ProSlot>
);

/** Placed by each screen; it carries no side margin of its own. */
export const AutoBackupBanner = React.memo(AutoBackupBannerView);
