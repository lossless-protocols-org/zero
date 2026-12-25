import React from 'react';
import {ScrollView, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {Row} from '../../../../ui/molecules/Row';
import {SectionHeader} from '../../../../ui/molecules/SectionHeader';
import type {IconName} from '../../../../ui/atoms/IconRegistry';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {goBack} from '../../../../platform/navigationUtils';
import {gs} from '../../../../ui/globalStyles';
import type {ParseKeys} from 'i18next';
import {storeInBuild} from '../../../../pro/storeInBuild';
import {getStoreStatus} from '../../../../pro/entitlementStore';
import {saysNoStore} from '../../../../pro/schema';

/**
 * What exists anyway, outside zero's reach: four things a person can act on.
 * `canBuyPro`: where Pro can be bought, the store also knows whether it was (E-15, owner 2026-12-14).
 */
const outside = (canBuyPro: boolean): ReadonlyArray<{icon: IconName; text: ParseKeys}> => [
  {icon: 'shopping-bag', text: canBuyPro ? 'settings.whatLeavesRowStorePro' : 'settings.whatLeavesRowStore'},
  {icon: 'share-2', text: 'settings.whatLeavesRowExports'},
  {icon: 'hard-drive', text: 'settings.whatLeavesRowBackup'},
  {icon: 'eye-off', text: 'settings.whatLeavesRowAccess'},
];

/**
 * What leaves this device (design audit 2026-12, P5-B1): the answer first,
 * "Nothing", then the four things outside zero's reach as rows of a few
 * words. It was a dialog of 108 words with a centred message.
 */
export const WhatLeavesScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  // The GitHub build has a billing module too, one that answers "there is no store" (asked at every
  // start, long before this screen can be opened): it must not speak of buying Pro (B120).
  const rows = outside(storeInBuild && !saysNoStore(getStoreStatus().lastAnswer));
  return (
    <PrimaryView colors={colors}>
      <AppBar variant="pushed" title={t('settings.whatLeavesDevice')} onBack={() => goBack()} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={gs.pb80}>
        <View accessible style={gs.mb10}>
          <PrimaryText token="screenTitle" weight="semibold">
            {t('settings.whatLeavesAnswer')}
          </PrimaryText>
          <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt4}>
            {t('settings.whatLeavesAnswerLine')}
          </PrimaryText>
        </View>
        <SectionHeader title={t('settings.whatLeavesOutside')} />
        <View style={[gs.rounded12, gs.overflowHidden, {backgroundColor: colors.containerColor}]}>
          {rows.map(item => (
            <Row key={item.text} icon={item.icon} title={t(item.text)} />
          ))}
        </View>
      </ScrollView>
    </PrimaryView>
  );
};
