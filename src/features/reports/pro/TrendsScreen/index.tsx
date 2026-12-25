import React from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {goBack} from '../../../../platform/navigationUtils';
import {TrendsBody} from '../TrendsBody';

/**
 * The Trends route (3.0 Pro, plan P12). Trends is Reports' second tab now
 * (RP7, design audit 2026-12); this route stays for a link to it, as the same
 * body under a pushed bar with the share action.
 */
export const TrendsScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  return (
    <PrimaryView colors={colors}>
      <TrendsBody
        renderHeader={share => <AppBar variant="pushed" title={t('trends.title')} onBack={goBack} trailing={share} />}
      />
    </PrimaryView>
  );
};
