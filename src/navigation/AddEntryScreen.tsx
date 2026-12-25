import React, {useCallback, useState} from 'react';
import {View} from 'react-native';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {ExpenseEntry} from '../features/spending/components/ExpenseEntry';
import {IncomeEntry} from '../features/money/components/IncomeEntry';
import {gs} from '../ui/globalStyles';
import {markAddScreenReady} from '../platform/startupMarker';
import {takeIncomeDraft, takeQuickAddDraft, type EntryCarry} from '../ui/quickAddDraft';
import type {EntryKind} from '../ui/molecules/EntryKindSwitch';
import type {HomeStackParamList} from './types';

const onFirstLayout = (): void => markAddScreenReady();

interface AddEntryProps {
  /** The side it opens on: Home's plus and zero://add open Spent; zero://money/add, the widget's Money in. */
  initial: EntryKind;
  /** Money in: a month to date the entry in (zero://money/add?yearMonth=…). */
  yearMonth?: string;
}

/**
 * One add screen for Spent and Money in (owner walk 2026-12-12). The switch,
 * the body's first row, swaps the form in place: no navigation, the bar's
 * title follows the side, and the amount, the day and the text (Spent's
 * title, Money in's note) carry across. It lives here, not in a feature,
 * because a feature cannot import another (3.0 plan): the forms stay in
 * spending and money. No switch when a sheet handed over a draft: the side
 * was already chosen there.
 */
const AddEntry: React.FC<AddEntryProps> = ({initial, yearMonth}) => {
  // Each handed over once: the quick-add sheet's "More details" (Spent), reconcile's (Money in).
  const [quickDraft] = useState(() => (initial === 'spent' ? takeQuickAddDraft() : null));
  const [incomeDraft] = useState(() => (initial === 'in' ? takeIncomeDraft() : null));
  const [kind, setKind] = useState(initial);
  const [carried, setCarried] = useState<EntryCarry>();
  const switchable = !quickDraft && !incomeDraft;
  const toIn = useCallback((carry: EntryCarry) => {
    setCarried(carry);
    setKind('in');
  }, []);
  const toSpent = useCallback((carry: EntryCarry) => {
    setCarried(carry);
    setKind('spent');
  }, []);

  return (
    <View style={gs.flex1} onLayout={initial === 'spent' ? onFirstLayout : undefined}>
      {kind === 'spent' ? (
        <ExpenseEntry
          key="spent"
          draft={quickDraft ?? undefined}
          carried={carried}
          onSwitchKind={switchable ? toIn : undefined}
        />
      ) : (
        <IncomeEntry
          key="in"
          yearMonth={yearMonth}
          draft={incomeDraft ?? undefined}
          carried={carried}
          onSwitchKind={switchable ? toSpent : undefined}
        />
      )}
    </View>
  );
};

/** Home's plus and zero://add: opens on Spent. */
export const AddTransactionsScreen = () => <AddEntry initial="spent" />;

/** zero://money/add, the widget's and Quick add's Money in: opens on Money in. */
export const AddIncomeScreen = () => {
  const yearMonth = useRoute<RouteProp<HomeStackParamList, 'AddIncomeScreen'>>().params?.yearMonth;
  return <AddEntry initial="in" yearMonth={yearMonth} />;
};
