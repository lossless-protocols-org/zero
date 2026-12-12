import {View} from 'react-native';
import React, {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {ScrollView, SheetManager, SheetProps} from 'react-native-actions-sheet';
import {useThemeColors} from '../hooks/useThemeColors';
import {CustomBottomSheet} from '../molecules/CustomBottomSheet';
import {PrimaryButton} from '../atoms/PrimaryButton';
import {PrimaryText} from '../atoms/PrimaryText';
import {gs} from '../globalStyles';

/**
 * Before a report PDF is shared (PD2, design audit 2026-12): what the file
 * holds, said plainly, with Share and Cancel. The count comes from the built
 * document, so the sheet never says more or less than the PDF holds. Closes
 * with true for Share; Cancel, the close button or a swipe close with nothing.
 */
export const PdfShareSheet: React.FC<SheetProps<'pdf-share-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const count = props.payload?.count ?? 0;

  const close = useCallback(
    (share: boolean) => {
      void SheetManager.hide(props.sheetId, {payload: share});
    },
    [props.sheetId],
  );

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{title: t('reports.pdfConfirmTitle'), showCloseButton: true, onClosePress: () => close(false)}}
      gestureEnabled>
      <View testID="pdf-share-sheet" style={[gs.flexShrink, gs.pb10]}>
        {/* F106 (I-048): at the largest text the words scroll and give way; Share and Cancel sit
            under them, outside the scroll, so they stay in reach. */}
        <ScrollView testID="pdf-share-body" style={gs.flexShrink} showsVerticalScrollIndicator={false}>
          <View style={[gs.px20, gs.pt5, gs.gap8]}>
            <PrimaryText token="body" color={colors.primaryText}>
              {count > 0 ? t('reports.pdfHoldsEntries', {count}) : t('reports.pdfHoldsNoEntries')}
            </PrimaryText>
            <PrimaryText token="meta" color={colors.secondaryText}>
              {t('reports.pdfMadeHere')}
            </PrimaryText>
          </View>
        </ScrollView>
        <View style={[gs.px20, gs.gap8, gs.mt15]}>
          <PrimaryButton onPress={() => close(true)} colors={colors} buttonTitle={t('reports.pdfShare')} />
          <PrimaryButton
            onPress={() => close(false)}
            colors={colors}
            variant="secondary"
            buttonTitle={t('common.cancel')}
          />
        </View>
      </View>
    </CustomBottomSheet>
  );
});
