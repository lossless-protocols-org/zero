import React, {useState} from 'react';
import {useNavigation, useRoute} from '@react-navigation/native';
import type {RouteProp} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {IncomeEntry} from '../../components/IncomeEntry';
import type {HomeStackParamList} from '../../../../navigation/types';
import {takeIncomeDraft} from '../../../../ui/quickAddDraft';
import {EntryKindSwitch} from '../../../../ui/molecules/EntryKindSwitch';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';

/**
 * A new money in. Reached from the Spent / Money in switch on Home's add
 * form (round three), the widget and reconcile. The switch goes back to
 * Spent; it is not offered when reconcile filled the form in.
 */
export const AddIncomeScreen = () => {
  const navigation = useNavigation<NativeStackNavigationProp<HomeStackParamList>>();
  const colors = useThemeColors();
  const yearMonth = useRoute<RouteProp<HomeStackParamList, 'AddIncomeScreen'>>().params?.yearMonth;
  // What reconcile filled in ("Record what's missing"), once.
  const [draft] = useState(takeIncomeDraft);
  const kindSwitch = draft ? undefined : (
    <EntryKindSwitch value="in" onChange={() => navigation.replace('AddTransactionsScreen')} colors={colors} />
  );
  return <IncomeEntry yearMonth={yearMonth} draft={draft ?? undefined} kindSwitch={kindSwitch} />;
};
