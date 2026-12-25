import React, {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {getStoreStatus} from '../../pro/entitlementStore';
import {saysNoStore, type EntitlementState} from '../../pro/schema';
import {storeInBuild} from '../../pro/storeInBuild';
import {IconButton} from '../atoms/IconButton';
import {useEntitlement} from '../hooks/useEntitlement';
import {useThemeColors} from '../hooks/useThemeColors';

/** Not paying, and nothing on its way: the states in which zero Pro can be started. */
const CAN_START: readonly EntitlementState[] = ['none', 'expired', 'revoked'];

/**
 * The quiet way to zero Pro from every tab (owner 2026-12-25, replacing "only the Settings row" of
 * decision 14): one icon in each tab's bar (AppBar `tab`), beside the Settings gear, the same mark the What's new
 * screen carries. It opens the upgrade sheet when tapped and does nothing by itself: no badge,
 * no dot, no count, no message.
 *
 * Drawn only for someone who could start Pro. Not while a plan exists in any state or a payment
 * is clearing (Settings says where that stands), and not in a build with no store (the GitHub
 * build, where nothing can be bought). Renders nothing otherwise, so the bar is as it was.
 */
export const ProEntryButton: React.FC = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const {state} = useEntitlement();
  const open = useCallback(() => {
    void SheetManager.show('upgrade-sheet');
  }, []);

  if (!CAN_START.includes(state) || !storeInBuild || saysNoStore(getStoreStatus().lastAnswer)) {
    return null;
  }
  return (
    <IconButton
      icon="sparkles"
      color={colors.positive}
      accessibilityLabel={t('pro.title')}
      accessibilityHint={t('pro.rowSubtitle')}
      onPress={open}
      testID="pro-entry"
    />
  );
};
