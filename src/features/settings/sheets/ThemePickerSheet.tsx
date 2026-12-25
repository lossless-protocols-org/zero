import {View} from 'react-native';
import React from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager, SheetProps} from 'react-native-actions-sheet';
import {CustomBottomSheet} from '../../../ui/molecules/CustomBottomSheet';
import {gs} from '../../../ui/globalStyles';
import {RadioRow} from '../../../ui/molecules/RadioRow';

const THEMES = ['light', 'dark', 'system'] as const;

/** ST6 (design audit 2026-12): a tap on a theme applies it and closes the sheet; no Save. */
export const ThemePickerSheet: React.FC<SheetProps<'theme-picker-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const current = props.payload?.currentTheme ?? 'system';
  const close = () => {
    void SheetManager.hide(props.sheetId);
  };

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{title: t('sheets.selectTheme'), showCloseButton: true, onClosePress: close}}
      gestureEnabled>
      <View style={[gs.pb10, gs.pt5]} accessibilityRole="radiogroup">
        {THEMES.map(theme => (
          <RadioRow
            key={theme}
            title={
              theme === 'light'
                ? t('settings.themeLight')
                : theme === 'dark'
                  ? t('settings.themeDark')
                  : t('settings.themeSystem')
            }
            selected={current === theme}
            onSelect={() => {
              props.payload?.onSelect?.(theme);
              close();
            }}
          />
        ))}
      </View>
    </CustomBottomSheet>
  );
});
