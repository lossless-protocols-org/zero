import React from 'react';
import {TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {gs} from '../../../ui/globalStyles';

/**
 * "Edit headings" under a list of the owner's headings, 48 dp tall (Money and Debts, M3). At the
 * start: the add button holds the bottom-end corner, and at the end the link sat under it (F150).
 */
export const EditHeadingsLink: React.FC<{onPress: () => void}> = ({onPress}) => {
  const {t} = useTranslation();
  return (
    <View testID="edit-headings-row" style={[gs.row, gs.mt8]}>
      <TouchableOpacity
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t('debtsTab.editHeadings')}
        testID="edit-headings"
        style={[gs.minH48, gs.justifyCenter]}>
        <PrimaryText token="meta" weight="medium">
          {t('debtsTab.editHeadings')}
        </PrimaryText>
      </TouchableOpacity>
    </View>
  );
};
