import React, {useCallback, useState} from 'react';
import {TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {SheetManager, type SheetProps} from 'react-native-actions-sheet';
import {CustomBottomSheet} from '../../../ui/molecules/CustomBottomSheet';
import {CustomInput} from '../../../ui/atoms/CustomInput';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Icon} from '../../../ui/atoms/Icons';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {ACCOUNT_KIND_MAX, accountKindKey, cleanAccountKind, isValidAccountKind} from '../../../domain/accounts';
import type {EditableHeading} from '../hooks/useEditHeadings';
import {logRejection} from '../../../platform/errorLog';
import {gs} from '../../../ui/globalStyles';
import {HintDisclosure} from '../../../ui/molecules/HintDisclosure';
import {useProFeature} from '../../../ui/hooks/useProFeature';

/**
 * Edit headings (board a-headings): every heading of Money or Debts with
 * how many accounts and people are under it, counted by kind (D8); a tap on
 * the heading renames it (D10), and every row under it follows (one batch, no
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
  const pro = useProFeature('accounts');
  /** "2 accounts", "3 people", or both (D8): a person is not counted as an account. */
  const countsOf = (heading: EditableHeading): string => {
    const accounts = t('debtsTab.headingCount', {count: heading.rows.accountIds.length});
    const people = t('debtsTab.headingPeople', {count: heading.rows.debtorIds.length});
    if (heading.rows.debtorIds.length === 0) {
      return accounts;
    }
    return heading.rows.accountIds.length === 0 ? people : t('debtsTab.headingAccountsAndPeople', {accounts, people});
  };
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
        setHeadings(list => {
          // B163: renamed to another heading's word, the two are one heading on Money and Debts (they
          // group by the word, any case), so they are one row here: that heading, with both rows' counts.
          const same = list.find(h => h.key !== heading.key && accountKindKey(h.label) === accountKindKey(next));
          if (!same) {
            return list.map(h => (h.key === heading.key ? {...h, label: next} : h));
          }
          const rows = {
            accountIds: [...same.rows.accountIds, ...heading.rows.accountIds],
            debtorIds: [...same.rows.debtorIds, ...heading.rows.debtorIds],
          };
          return list.filter(h => h.key !== heading.key).map(h => (h.key === same.key ? {...h, rows} : h));
        });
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
                accessibilityRole="button"
                accessibilityLabel={t('common.done')}
                // F111: the box is the 48 × 48 target; a slop around an 18 glyph was never measured.
                style={gs.minTouchBox}>
                <Icon name="check" size={18} color={colors.primaryText} />
              </TouchableOpacity>
            </View>
          ) : (
            // D10: the whole row starts the rename (48 dp or more); the pencil only marks it.
            <TouchableOpacity
              key={heading.key}
              onPress={() => {
                setWord(heading.label);
                setEditing(heading.key);
              }}
              accessibilityRole="button"
              accessibilityLabel={t('debtsTab.renameHeading', {name: heading.label, counts: countsOf(heading)})}
              accessibilityHint={t('debtsTab.renameHeadingHint')}
              testID={`rename-${heading.key}`}
              style={[gs.rowCenter, gs.gap12, gs.minH52, gs.borderBottom1, {borderBottomColor: colors.iconContainer}]}>
              <PrimaryText token="body" weight="medium" numberOfLines={1} style={gs.flex1}>
                {heading.label}
              </PrimaryText>
              <PrimaryText token="meta" color={colors.secondaryText}>
                {countsOf(heading)}
              </PrimaryText>
              <Icon name="pencil" size={16} color={colors.secondaryText} />
            </TouchableOpacity>
          ),
        )}
        <TouchableOpacity
          onPress={() => {
            // N-02: the form opens once the sheet's Modal is gone, not on a timer (I-038, as BudgetSheet).
            logRejection(SheetManager.hide(props.sheetId).then(() => onNew?.()));
          }}
          accessibilityRole="button"
          accessibilityLabel={t('debtsTab.newHeading')}
          style={[gs.rowCenter, gs.gap12, gs.minH52]}>
          <Icon name="plus" size={18} color={colors.primaryText} />
          <PrimaryText token="body" weight="medium">
            {t('debtsTab.newHeading')}
          </PrimaryText>
        </TouchableOpacity>
        <View style={[gs.mt6, gs.px3]}>
          {/* D8: without Pro there are no accounts, so the sentence names none. */}
          <HintDisclosure
            id="debtsTab.headingsSentence"
            text={pro ? t('debtsTab.headingsSentence') : t('debtsTab.headingsSentenceFree')}
          />
        </View>
      </View>
    </CustomBottomSheet>
  );
});
