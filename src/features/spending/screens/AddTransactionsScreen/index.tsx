import React, {useState} from 'react';
import {View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {ExpenseEntry} from '../../components/ExpenseEntry';
import {gs} from '../../../../ui/globalStyles';
import {markAddScreenReady} from '../../../../platform/startupMarker';
import {takeQuickAddDraft} from '../../../../ui/quickAddDraft';
import {EntryKindSwitch} from '../../../../ui/molecules/EntryKindSwitch';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import type {HomeStackParamList} from '../../../../navigation/types';

const onFirstLayout = (): void => markAddScreenReady();

/**
 * Home's plus (round three, the thesis): a new entry, Spent by default. The
 * switch turns it into Money in. Not offered when the quick-add sheet
 * already chose "spent" and handed over what was typed.
 */
export const AddTransactionsScreen = () => {
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();
  const colors = useThemeColors();
  // What the quick-add sheet had typed, when the user asked for "More details" (once).
  const [draft] = useState(takeQuickAddDraft);
  const kindSwitch = draft ? undefined : (
    <EntryKindSwitch value="spent" onChange={() => navigation.replace('AddIncomeScreen', {})} colors={colors} />
  );
  return (
    <View style={gs.flex1} onLayout={onFirstLayout}>
      <ExpenseEntry draft={draft ?? undefined} kindSwitch={kindSwitch} />
    </View>
  );
};
