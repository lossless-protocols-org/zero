import React from 'react';
import {View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {goBack} from '../../../../platform/navigationUtils';
import {gs} from '../../../../ui/globalStyles';
import {flowLicenceText} from '../../licenceText';
import notices from '../../../../constants/notices.json';

type Notice = (typeof notices.entries)[number];

const keyOf = (notice: Notice) => notice.name;

/** Each notice's text flowed for the screen (M-002), worked out when its card is first drawn. */
const flowed = new Map<string, string>();
const textOf = (notice: Notice): string => {
  const kept = flowed.get(notice.name);
  if (kept !== undefined) {
    return kept;
  }
  const text = flowLicenceText(notice.text);
  flowed.set(notice.name, text);
  return text;
};

/**
 * Licences (launch item C-24): zero's own GPL-3.0 notice with its source link,
 * then the copyright and licence notice of every library and the font the app
 * includes, from the bundled src/constants/notices.json (scripts/notices.mjs).
 * One list item per notice, so a long licence never lays out the whole page.
 */
export const LicencesScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const renderItem = ({item}: {item: Notice}) => (
    <View style={[gs.rounded12, gs.mb10, gs.p16, {backgroundColor: colors.containerColor}]}>
      <PrimaryText token="body" weight="semibold">
        {item.version === null ? item.name : `${item.name} ${item.version}`}
      </PrimaryText>
      <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb10}>
        {item.licence}
      </PrimaryText>
      <PrimaryText token="meta" selectable>
        {textOf(item)}
      </PrimaryText>
    </View>
  );
  return (
    <PrimaryView colors={colors}>
      <AppBar variant="pushed" title={t('settings.licences')} onBack={() => goBack()} />
      <FlashList
        data={notices.entries}
        keyExtractor={keyOf}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={gs.pb80}
        ListHeaderComponent={
          <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb10}>
            {t('settings.licencesIntro')}
          </PrimaryText>
        }
      />
    </PrimaryView>
  );
};
