import React, {useCallback, useState} from 'react';
import {TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {SheetManager, type SheetProps} from 'react-native-actions-sheet';
import {CustomBottomSheet} from '../../../ui/atoms/CustomBottomSheet';
import {CustomInput} from '../../../ui/atoms/CustomInput';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Icon} from '../../../ui/atoms/Icons';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {ACCOUNT_KIND_MAX, cleanAccountKind, isValidAccountKind} from '../../../domain/accounts';
import type {EditableHeading} from '../hooks/useEditHeadings';
import {logRejection} from '../../../platform/errorLog';
import {gs, hitSlop} from '../../../ui/globalStyles';

/**
 * Edit headings (board a-headings): every heading of the Debts side with how
 * many accounts are under it (a person is an account, thesis section 4);
 * the pencil renames it, and every row under it follows (one batch, no
 * figure but the subtotals moves, R20). "New heading" opens the add form,
 * where a new word is typed under List under: a heading with no row is not
 * stored anywhere. Headings are not reordered here: people carry no stored
 * order (no schema change).
 */
export const EditHeadingsSheet: React.FC<SheetProps<'edit-headings-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const {onRename, onNew} = props.payload ?? {};
  const [headings, setHeadings] = useState<readonly EditableHeading[]>(props.payload?.headings ?? []);
  const [editing, setEditing] = useState<string | null>(null);
  const [word, setWord] = useState('');
  const close = useCallback(() => {
    void SheetManager.hide(props.sheetId);
  }, [props.sheetId]);

  const save = useCallback(
    async (heading: EditableHeading) => {
      const next = cleanAccountKind(word);
      if (next === '' || next === heading.label || !isValidAccountKind(next) || !onRename) {
        setEditing(null);
        return;
      }
      if (await onRename(heading.rows, next)) {
        setHeadings(list => list.map(h => (h.key === heading.key ? {...h, label: next} : h)));
      }
      setEditing(null);
    },
    [word, onRename],
  );

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{title: t('debtsTab.editHeadings'), showCloseButton: true, onClosePress: close}}
      gestureEnabled>
      <View style={[gs.px16, gs.pt10, gs.pb20]}>
        {headings.map(heading =>
          editing === heading.key ? (
            <View key={heading.key} style={[gs.rowCenter, gs.gap10, gs.py5]}>
              <View style={gs.flex1}>
                <CustomInput
                  colors={colors}
                  input={word}
                  setInput={setWord}
                  placeholder={heading.label}
                  maxLength={ACCOUNT_KIND_MAX}
                  autoCapitalize="words"
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={() => logRejection(save(heading))}
                />
              </View>
              <TouchableOpacity
                onPress={() => logRejection(save(heading))}
                hitSlop={hitSlop}
                accessibilityRole="button"
                accessibilityLabel={t('common.done')}
                style={[gs.minTouch, gs.center]}>
                <Icon name="check" size={18} color={colors.primaryText} />
              </TouchableOpacity>
            </View>
          ) : (
            <View
              key={heading.key}
              style={[gs.rowCenter, gs.gap12, gs.minH52, gs.borderBottom1, {borderBottomColor: colors.iconContainer}]}>
              <PrimaryText size={14} weight="medium" numberOfLines={1} style={gs.flex1}>
                {heading.label}
              </PrimaryText>
              <PrimaryText size={11} color={colors.secondaryText}>
                {t('debtsTab.headingCount', {count: heading.count})}
              </PrimaryText>
              <TouchableOpacity
                onPress={() => {
                  setWord(heading.label);
                  setEditing(heading.key);
                }}
                hitSlop={hitSlop}
                accessibilityRole="button"
                accessibilityLabel={t('debtsTab.rename', {name: heading.label})}
                testID={`rename-${heading.key}`}
                style={[gs.minTouch, gs.center]}>
                <Icon name="pencil" size={16} color={colors.secondaryText} />
              </TouchableOpacity>
            </View>
          ),
        )}
        <TouchableOpacity
          onPress={() => {
            close();
            // Let the sheet finish closing before the form opens.
            setTimeout(() => onNew?.(), 250);
          }}
          accessibilityRole="button"
          accessibilityLabel={t('debtsTab.newHeading')}
          style={[gs.rowCenter, gs.gap12, gs.minH52]}>
          <Icon name="plus" size={18} color={colors.primaryText} />
          <PrimaryText size={14} weight="medium">
            {t('debtsTab.newHeading')}
          </PrimaryText>
        </TouchableOpacity>
        <PrimaryText size={11} color={colors.secondaryText} style={[gs.mt6, gs.px3]}>
          {t('debtsTab.headingsSentence')}
        </PrimaryText>
      </View>
    </CustomBottomSheet>
  );
});
