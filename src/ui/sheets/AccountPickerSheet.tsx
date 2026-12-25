import React, {useCallback, useMemo} from 'react';
import {TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {ScrollView, SheetManager, type SheetProps} from 'react-native-actions-sheet';
import {CustomBottomSheet} from '../molecules/CustomBottomSheet';
import {PrimaryText} from '../atoms/PrimaryText';
import {Amount} from '../atoms/Amount';
import {Icon} from '../atoms/Icons';
import {AccountHeadingTitle} from '../molecules/AccountHeadingList';
import {useThemeColors} from '../hooks/useThemeColors';
import {useFormatAmount} from '../hooks/useFormatAmount';
import {usePickerBalances} from '../hooks/usePickerBalances';
import {formatBalance} from '../accountWords';
import {displayAccountName} from '../../i18n/displayNames';
import type {AccountSummary} from '../../data/services/accountService';
import {gs} from '../globalStyles';

type PickerRow = Pick<AccountSummary, 'id' | 'name' | 'icon' | 'color'>;

/**
 * The account an entry goes to (3.0, Pro): one tap picks and closes. Lists
 * the user's active accounts only; an entry already on an archived one keeps
 * it unless the user picks another here. Given `groups` (CU3), the accounts
 * sit under the Money and Debts tabs' own headings, each with today's
 * balance; an account in no group follows them. The list scrolls inside the
 * sheet (NEW-3), so the last of many accounts can be reached at any text size.
 */
export const AccountPickerSheet: React.FC<SheetProps<'account-picker-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const {accounts = [], selectedId, onSelect, noneLabel, groups, balances: given} = props.payload ?? {};
  // Grouped with no balances of the caller's own: today's are read now the sheet is open.
  const read = usePickerBalances(groups !== undefined && given === undefined);
  const balances = given ?? read;

  const choose = useCallback(
    (id: string) => {
      onSelect?.(id);
      void SheetManager.hide(props.sheetId);
    },
    [onSelect, props.sheetId],
  );

  // A debt may move through no account: offered first, as id '', under no heading.
  const sections = useMemo((): Array<{key: string; label?: string; rows: PickerRow[]}> => {
    const none: PickerRow[] = noneLabel === undefined ? [] : [{id: '', name: noneLabel, icon: '', color: ''}];
    if (!groups) {
      return [{key: 'all', rows: [...none, ...accounts]}];
    }
    const byId = new Map(accounts.map(account => [account.id, account]));
    const listed = new Set<string>();
    const grouped = groups.map(group => ({
      key: `g:${group.label}`,
      label: group.label,
      rows: group.ids.flatMap(id => {
        const account = byId.get(id);
        if (!account || listed.has(id)) {
          return [];
        }
        listed.add(id);
        return [account];
      }),
    }));
    return [
      {key: 'none', rows: none},
      ...grouped.filter(group => group.rows.length > 0),
      {key: 'rest', rows: accounts.filter(account => !listed.has(account.id))},
    ].filter(section => section.rows.length > 0);
  }, [accounts, groups, noneLabel]);

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{
        title: t('accounts.pickTitle'),
        showCloseButton: true,
        onClosePress: () => {
          void SheetManager.hide(props.sheetId);
        },
      }}
      gestureEnabled>
      <ScrollView testID="account-picker-scroll" contentContainerStyle={[gs.px20, gs.pb10, gs.pt5]}>
        {sections.map(section => (
          <View key={section.key}>
            {section.label ? <AccountHeadingTitle label={section.label} /> : null}
            {section.rows.map(account => {
              const checked = account.id === selectedId;
              const name = account.id === '' ? account.name : displayAccountName(account.name, t);
              const balance = account.id === '' ? undefined : balances?.get(account.id);
              const figure = balance === undefined ? '' : formatBalance(formatAmount, balance);
              return (
                <TouchableOpacity
                  key={account.id}
                  onPress={() => choose(account.id)}
                  activeOpacity={0.6}
                  accessibilityRole="radio"
                  accessibilityLabel={[name, figure].filter(Boolean).join(', ')}
                  accessibilityState={{checked}}>
                  <View style={[gs.rowBetweenCenter, gs.py12, gs.gap10]}>
                    <View style={[gs.rowCenter, gs.gap10, gs.flex1]}>
                      {account.id === '' ? null : (
                        <Icon dynamicName={account.icon} size={18} color={account.color || colors.primaryText} />
                      )}
                      <PrimaryText token="body" weight={checked ? 'semibold' : 'medium'} style={gs.flexShrink}>
                        {name}
                      </PrimaryText>
                    </View>
                    {figure ? (
                      <Amount
                        token="body"
                        weight="medium"
                        color={balance !== undefined && balance < 0 ? colors.owed : colors.primaryText}>
                        {figure}
                      </Amount>
                    ) : null}
                    {checked ? <Icon name="check" size={18} color={colors.positive} /> : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </CustomBottomSheet>
  );
});
