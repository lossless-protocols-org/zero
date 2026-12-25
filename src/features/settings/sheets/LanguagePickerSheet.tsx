import {View} from 'react-native';
import React from 'react';
import {SheetManager, SheetProps} from 'react-native-actions-sheet';
import {useTranslation} from 'react-i18next';
import {CustomBottomSheet} from '../../../ui/molecules/CustomBottomSheet';
import {gs} from '../../../ui/globalStyles';
import {RadioRow} from '../../../ui/molecules/RadioRow';

import {LANGUAGES} from '../languages';

/** ST6 (design audit 2026-12): a tap on a language applies it and closes the sheet; no Save. */
export const LanguagePickerSheet: React.FC<SheetProps<'language-picker-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const current = props.payload?.currentLanguage ?? 'en';
  const close = () => {
    void SheetManager.hide(props.sheetId);
  };

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{title: t('settings.language'), showCloseButton: true, onClosePress: close}}
      gestureEnabled>
      <View style={[gs.pb10, gs.pt5]}>
        <View accessibilityRole="radiogroup">
          {LANGUAGES.map(lang => (
            <RadioRow
              key={lang.code}
              title={lang.label}
              selected={current === lang.code}
              onSelect={() => {
                props.payload?.onSelect?.(lang.code);
                close();
              }}
            />
          ))}
        </View>
      </View>
    </CustomBottomSheet>
  );
});
