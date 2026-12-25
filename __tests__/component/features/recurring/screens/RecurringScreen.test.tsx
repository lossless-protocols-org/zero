/**
 * The Coming up screen (3.0 Pro, P9; canvas 2026-11-21, board a-comingup):
 * still to pay as a plan, what is due before the month's end (swipe right
 * Paid, left Skip), and everything that repeats grouped Money in, Spent,
 * Moves; a rule behind offers "add them" or "start from today", each a
 * deliberate tap; an occurrence that varies waits to be confirmed or skipped.
 * Real LokiJS database.
 */
import React from 'react';
import {StyleSheet, type StyleProp, type TextStyle, type ViewStyle} from 'react-native';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import {Q} from '@nozbe/watermelondb';
import {SheetManager} from 'react-native-actions-sheet';
import {database} from '../../../../../src/data/database/database';
import type {Expense} from '../../../../../src/data/database/models/Expense';
import type {RecurringRule} from '../../../../../src/data/database/models/RecurringRule';
import {todayIsoDay} from '../../../../../src/domain/dates';
import {formatDisplayDate} from '../../../../../src/platform/dateFormat';
import {RecurringScreen} from '../../../../../src/features/recurring/screens/RecurringScreen';
import {MOVE_TINT} from '../../../../../src/features/recurring/ruleCopy';
import {getRuleById} from '../../../../../src/data/services/recurringService';
import {setRecurringState} from '../../../../../src/pro/recurringState';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {seedRule} from '../../../../harness/recurringSeed';
import {renderInApp} from '../../../../harness/render';
import type {Due} from '../../../../../src/domain/commitments';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {StorageService} from '../../../../../src/platform/storage';
import * as services from '../../../../harness/services';
import {store} from '../../../../../src/store/store';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';

/** The hatch is hidden from screen readers (it says nothing); the queries look for it anyway. */
const HIDDEN = {includeHiddenElements: true};

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
// Jest's own window is at 2× (large text); the one-line test sets the default size.
const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 2};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

// The gesture is not under test (its mock timers outlive a test): a swipeable row is its content,
// with its two swipe actions as buttons named as a screen reader names them.
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {Pressable, Text, View} = require('react-native');
  return {
    SwipeableRow: (props: {
      children: React.ReactNode;
      onPress?: () => void;
      onEdit?: () => void;
      onDelete?: () => void;
      editLabel?: string;
      deleteLabel?: string;
      editOnSwipe?: boolean;
      accessibilityLabel?: string;
    }) => (
      <View accessibilityLabel={props.accessibilityLabel}>
        {/* The tap is the SwipeableRow's (F124), so the row's words open what it opens. */}
        <Pressable onPress={props.onPress}>{props.children}</Pressable>
        {props.editOnSwipe ? <Text>paid on the swipe</Text> : null}
        <Pressable accessibilityRole="button" onPress={props.onEdit}>
          <Text>{`swipe right: ${props.editLabel ?? ''}`}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={props.onDelete}>
          <Text>{`swipe left: ${props.deleteLabel ?? ''}`}</Text>
        </Pressable>
      </View>
    ),
  };
});

// What is due is read by useCommitments (its own suite); here the screen is given it.
let mockDue: Due[] = [];
jest.mock('../../../../../src/ui/hooks/useCommitments', () => ({
  useCommitments: () => {
    const {commitmentParts} = jest.requireActual('../../../../../src/domain/commitments');
    return {
      due: mockDue,
      ...commitmentParts(mockDue),
      lastDay: '2026-11-30',
      nextStart: '2026-12-01',
    };
  },
}));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  resetDialogs();
  jest.mocked(navigate).mockClear();
  setRecurringState({behind: [], asks: []});
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async () => {
  await renderInApp(<RecurringScreen />);
  await settle();
};

it('everything that repeats is listed under Money in, Spent and Moves, folds away, and opens to edit', async () => {
  // Far in the future, so nothing of theirs is "coming up" and each title appears once.
  const rent = await seedRule(seed, {startDate: '2099-01-01'});
  await seedRule(seed, {
    target: 'transfer',
    title: 'SIP',
    categoryId: '',
    toAccountId: seed.fund,
    amount: 5000,
    startDate: '2099-01-01',
  });
  setMockTranslations({
    'recurring.moveTo': 'Move to {{account}}',
    'recurring.cadenceWordMonthly': 'monthly',
    'recurring.nextOn': 'next {{date}}',
  });
  await show();
  // Open as drawn; each group a heading, a group with no rule none.
  expect(screen.getByText('recurring.allRulesCount')).toBeTruthy();
  expect(screen.getByText('recurring.groupSpent')).toBeTruthy();
  expect(screen.getByText('recurring.groupMoves')).toBeTruthy();
  expect(screen.queryByText('recurring.groupIn')).toBeNull();
  // Coming up r2 (owner walk 2026-12-12): the group heading already says Spent or Moves, so the line
  // does not: "Snacks · monthly · next 1 Jan", "Move to <fund> · monthly · next 1 Jan".
  // Launch fix run: a next run in another year names the year (2099 here).
  const next = `next ${formatDisplayDate('2099-01-01', 'date')}`;
  // The rent's line and the move's: neither starts with a kind word.
  expect(screen.getAllByText(new RegExp(`^[^·]+ · monthly · ${next}$`))).toHaveLength(2);
  expect(screen.getByText(new RegExp(`^Move to .+ · monthly · ${next}$`))).toBeTruthy();
  expect(screen.queryByText(/recurring\.kind/)).toBeNull();
  await fireEvent.press(screen.getByText('Rent'));
  expect(navigate).toHaveBeenLastCalledWith('RuleFormScreen', {ruleId: rent});
  await fireEvent.press(screen.getByText('recurring.allRulesCount'));
  expect(screen.queryByText('recurring.groupSpent')).toBeNull();
});

// Coming up r2 (owner walk 2026-12-12): the date tiles looked alien. Every row is the app's card Row
// with its category's icon, one line under the title, as Home, Money and Debts; the day is on the line.
describe('rows as the rest of the app draws them', () => {
  afterEach(() => {
    mockWindow.fontScale = 2;
    mockDue = [];
    setRecurringState({behind: [], asks: []});
  });

  it('draws card rows with the category icon and no date tile', async () => {
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    mockDue = [{ruleId: gym, index: 0, day: '2026-11-20', title: 'Gym', target: 'expense', amount: 750, leaves: true}];
    await show();
    expect(screen.queryAllByTestId('day-tile')).toHaveLength(0);
    // The coming-up row and the rule's row, each with its icon tile.
    expect(screen.getAllByTestId('row-tile')).toHaveLength(2);
    // The day the tile used to show is on the line: "<category> · 20 Nov".
    expect(screen.getByText(new RegExp(` · ${formatDisplayDate('2026-11-20', 'dayMonth')}$`))).toBeTruthy();
  });

  it('keeps every line to one line at the default text size, as Money and Debts', async () => {
    mockWindow.fontScale = 1;
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    const bill = await seedRule(seed, {title: 'Electricity', amount: null, startDate: '2099-01-01'});
    mockDue = [{ruleId: gym, index: 0, day: '2026-11-20', title: 'Gym', target: 'expense', amount: 750, leaves: true}];
    setRecurringState({
      behind: [{ruleId: gym, title: 'Gym', missed: 2}],
      asks: [{ruleId: bill, index: 0, day: '2026-11-01', target: 'expense', title: 'Electricity'}],
    });
    await show();
    const lines = screen.getAllByText(/ · /).filter(line => line.props['numberOfLines'] !== undefined);
    // The ask's, the coming-up row's and the two rules' lines; the missed line has no dot.
    expect(lines.length).toBeGreaterThanOrEqual(4);
    for (const line of lines) {
      expect(line.props['numberOfLines']).toBe(1);
    }
    expect(screen.getByText('recurring.missedLine').props['numberOfLines']).toBe(1);
  });

  it('marks what needs you with the Needs you tag Debts uses, and has no inline buttons', async () => {
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    const bill = await seedRule(seed, {title: 'Electricity', amount: null, startDate: '2099-01-01'});
    setRecurringState({
      behind: [{ruleId: gym, title: 'Gym', missed: 2}],
      asks: [{ruleId: bill, index: 0, day: '2026-11-01', target: 'expense', title: 'Electricity'}],
    });
    await show();
    expect(screen.getAllByTestId('row-tag')).toHaveLength(2);
    expect(screen.getAllByText('debtsTab.needsYouTag')).toHaveLength(2);
    // The old pills are gone; each action is the row's (tap, swipe, long press, screen reader).
    expect(screen.queryByText('recurring.confirm')).toBeNull();
    expect(screen.queryByText('recurring.skip')).toBeNull();
    expect(screen.queryByText('recurring.missedAdd')).toBeNull();
    expect(screen.queryByText('recurring.missedSkip')).toBeNull();
  });

  // Owner walk 2026-12-12 (Coming up r2, follow-up): what has not happened yet is set apart from real
  // entries by the budget meter's hatch; the rules themselves (the list of what repeats) are not.
  it('hatches every upcoming and needs-you row, and no rule row', async () => {
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    const bill = await seedRule(seed, {title: 'Electricity', amount: null, startDate: '2099-01-01'});
    mockDue = [{ruleId: gym, index: 0, day: '2026-11-20', title: 'Gym', target: 'expense', amount: 750, leaves: true}];
    setRecurringState({
      behind: [{ruleId: gym, title: 'Gym', missed: 2}],
      asks: [{ruleId: bill, index: 0, day: '2026-11-01', target: 'expense', title: 'Electricity'}],
    });
    await show();
    // The ask, the missed runs and the Before row; not the two rules under Spent.
    expect(screen.getAllByTestId('row-hatch', HIDDEN)).toHaveLength(3);
    expect(screen.getAllByTestId('row-tile')).toHaveLength(5);
    // The tag sits on the hatch, as Debts draws it.
    expect(screen.getAllByTestId('row-tag')).toHaveLength(2);
  });

  // Device feedback 2026-12-12: the cards were of different heights (a tag beside a long name, a
  // two-line title, the missed line). Every kind of card is the same 52 at the default size: one title
  // line and one subtitle line, the tag inline.
  it('draws every kind of card at one height at the default text size', async () => {
    mockWindow.fontScale = 1;
    const gym = await seedRule(seed, {title: 'Gym membership with a long name', amount: 750, startDate: '2099-01-01'});
    const bill = await seedRule(seed, {title: 'Electricity for the whole flat', amount: null, startDate: '2099-01-01'});
    const save = await seedRule(seed, {
      target: 'transfer',
      title: 'Saving',
      categoryId: '',
      toAccountId: seed.fund,
      amount: 500,
      startDate: '2099-01-01',
    });
    mockDue = [
      {
        ruleId: gym,
        index: 0,
        day: '2026-11-20',
        title: 'Gym membership with a long name',
        target: 'expense',
        amount: 750,
        leaves: true,
      },
      {
        ruleId: gym,
        index: 1,
        day: '2026-11-27',
        title: 'Gym membership with a long name',
        target: 'expense',
        amount: 750,
        leaves: true,
      },
      {ruleId: save, index: 0, day: '2026-11-21', title: 'Saving', target: 'transfer', amount: 500, leaves: true},
    ];
    setRecurringState({
      behind: [{ruleId: gym, title: 'Gym membership with a long name', missed: 2}],
      asks: [{ruleId: bill, index: 0, day: '2026-11-01', target: 'expense', title: 'Electricity for the whole flat'}],
    });
    await show();
    // The ask, the missed runs, two Before rows (one folded) and three rules.
    const bodies = screen.getAllByTestId('row-body');
    expect(bodies).toHaveLength(7);
    for (const body of bodies) {
      const style = StyleSheet.flatten(body.props['style'] as StyleProp<ViewStyle>) ?? {}; // a host style prop
      expect(style.minHeight).toBe(52);
      expect(style.height).toBeUndefined();
      // Every word in a card is one line: title, subtitle, figure, value and tag.
      for (const words of within(body).getAllByText(/./)) {
        expect(words.props['numberOfLines']).toBe(1);
      }
    }
  });

  // Device feedback 2026-12-12: the hatch takes the row's own colour, as its icon tile; a move its own.
  it('tints each planned row’s hatch with its category colour, and a move with the move colour', async () => {
    const red = await services.createCategory('Gym fees', seed.userId, 'dumbbell', '#D25555', 'expense');
    await store.dispatch(fetchCategories());
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, categoryId: red, startDate: '2099-01-01'});
    const save = await seedRule(seed, {
      target: 'transfer',
      title: 'Saving',
      categoryId: '',
      toAccountId: seed.fund,
      amount: 500,
      startDate: '2099-01-01',
    });
    mockDue = [
      {ruleId: gym, index: 0, day: '2026-11-20', title: 'Gym', target: 'expense', amount: 750, leaves: true},
      {ruleId: save, index: 0, day: '2026-11-21', title: 'Saving', target: 'transfer', amount: 500, leaves: true},
    ];
    await show();
    const hatches = screen.getAllByTestId('row-hatch', HIDDEN);
    expect(hatches).toHaveLength(2);
    for (const hatch of hatches) {
      await fireEvent(hatch, 'layout', {nativeEvent: {layout: {x: 0, y: 0, width: 328, height: 52}}});
    }
    const inks = screen
      .getAllByTestId('hatch-stripes', HIDDEN)
      .map(
        band =>
          StyleSheet.flatten(within(band).getAllByTestId('hatch-stripe', HIDDEN)[0]!.props['style']).backgroundColor,
      ); // stripes drawn after layout
    expect(inks).toEqual(['#D25555', MOVE_TINT]);
  });

  // Missed runs have two ways out and neither is the obvious one: a tap opens the menu of both,
  // whatever the swipe setting, so neither is swipe-only.
  it('a tap on missed runs opens the menu of Add them and Start from today', async () => {
    const menu = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    setRecurringState({behind: [{ruleId: gym, title: 'Gym', missed: 2}], asks: []});
    try {
      await show();
      await fireEvent.press(screen.getByText('recurring.missedLine'));
      expect(menu).toHaveBeenCalledWith(
        'row-actions-sheet',
        expect.objectContaining({
          payload: expect.objectContaining({editLabel: 'recurring.missedAdd', deleteLabel: 'recurring.missedSkip'}),
        }),
      );
    } finally {
      menu.mockRestore();
    }
  });
});

it('with nothing yet, says what it is for in the one empty state, with its own add button (P4-C7)', async () => {
  await show();
  expect(screen.getByTestId('empty-state')).toBeTruthy();
  expect(screen.getByText('recurring.emptyBody')).toBeTruthy();
  // The empty state's button and the corner add button both add a rule.
  const adds = screen.getAllByRole('button', {name: 'recurring.add'});
  expect(adds).toHaveLength(2);
  await fireEvent.press(adds[0]!); // length checked above
  expect(navigate).toHaveBeenLastCalledWith('RuleFormScreen', {});
});

// Coming up r2 (owner walk 2026-12-12): the P4-F1 trial drew this screen's sentences in the system
// font, the one screen that did; the owner ruled it out. Every word is the app's Google Sans Code.
it('draws every word in the app’s typeface, as every other screen', async () => {
  const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
  mockDue = [{ruleId: gym, index: 0, day: '2026-11-20', title: 'Gym', target: 'expense', amount: 750, leaves: true}];
  setRecurringState({behind: [{ruleId: gym, title: 'Gym', missed: 2}], asks: []});
  try {
    await show();
    // The swipe mock's own Texts above are not the screen's.
    const words = screen
      .getAllByText(/./)
      .filter(word => !/^(swipe |paid on the swipe)/.test(String(word.props['children'])));
    expect(words.length).toBeGreaterThan(10);
    for (const word of words) {
      const style = StyleSheet.flatten(word.props['style'] as StyleProp<TextStyle>); // a Text's style prop
      expect(style?.fontFamily).toMatch(/^GoogleSansCode-/);
    }
  } finally {
    mockDue = [];
  }
});

it('adds a rule from the corner add button, as every list does, not from the header (P4-C6)', async () => {
  await seedRule(seed, {}, '2026-08-01');
  await show();
  // One add button, and it is the one in the corner: the header has none.
  expect(screen.getAllByRole('button', {name: 'recurring.add'})).toHaveLength(1);
  const add = within(screen.getByTestId('fab-corner')).getByRole('button', {name: 'recurring.add'});
  await fireEvent.press(add);
  expect(navigate).toHaveBeenLastCalledWith('RuleFormScreen', {});
});

it('a rule behind: "add them" makes each missed entry; "start from today" skips them', async () => {
  const rent = await seedRule(seed, {startDate: '2026-08-01'}, '2026-08-01');
  setRecurringState({behind: [{ruleId: rent, title: 'Rent', missed: 3}], asks: []});
  await show();
  // Coming up r2: the row's actions (swipe, long press, screen reader), no inline buttons.
  await fireEvent.press(screen.getByText('swipe right: recurring.missedAdd'));
  await settle();
  expect(await database.get('expenses').query().fetchCount()).toBeGreaterThanOrEqual(3);
  const other = await seedRule(seed, {title: 'Gym', startDate: '2026-08-02'}, '2026-08-02');
  await act(async () => setRecurringState({behind: [{ruleId: other, title: 'Gym', missed: 3}], asks: []}));
  await settle();
  await fireEvent.press(screen.getByText('swipe left: recurring.missedSkip'));
  await settle();
  // Moved past every missed occurrence, to today or later; nothing was made for them.
  expect(((await getRuleById(other))?.nextRun ?? '') >= todayIsoDay()).toBe(true);
  expect(await database.get('expenses').query(Q.where('title', 'Gym')).fetchCount()).toBe(0);
});

it('an occurrence that varies is confirmed on its own screen, or skipped after asking', async () => {
  const bill = await seedRule(seed, {title: 'Electricity', amount: null});
  setRecurringState({
    behind: [],
    asks: [{ruleId: bill, index: 0, day: '2026-11-01', target: 'expense', title: 'Electricity'}],
  });
  await show();
  // Coming up r2: a tap on the row opens Enter amount; the swipe right does too; left is Skip.
  await fireEvent.press(screen.getAllByText('Electricity')[0]!); // the ask is drawn first
  expect(navigate).toHaveBeenLastCalledWith('ConfirmRecurringScreen', {ruleId: bill, index: 0});
  jest.mocked(navigate).mockClear();
  await fireEvent.press(screen.getByText('swipe right: recurring.confirm'));
  expect(navigate).toHaveBeenLastCalledWith('ConfirmRecurringScreen', {ruleId: bill, index: 0});
  await fireEvent.press(screen.getByText('swipe left: recurring.skip'));
  await settle();
  expect(dialogsSaid()).toEqual(['warning: recurring.skipConfirm']);
  expect((await getRuleById(bill))?.nextIndex).toBe(1);
});

describe('what is still to come this month', () => {
  afterEach(() => {
    mockDue = [];
    setMockTranslations({});
  });
  beforeEach(() => setMockTranslations({}));

  // CU4 (design audit 2026-12): a folded row's value is its first occurrence, the one Paid writes;
  // the run's sum moves to its line ("then 2 more, ₹1,260 in all"). This reverses H5's value.
  it('opens with the sum still to pay, and folds a rule that comes several times into one line', async () => {
    setMockTranslations({'recurring.thenMoreInAll': 'then {{count}} more, {{amount}} in all'});
    StorageService.setNumber('hint_seen_recurring.planNote', 0);
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    const milk = await seedRule(seed, {title: 'Milk', amount: 420, cadence: 'weekly', startDate: '2099-01-01'});
    const due = (ruleId: string, title: string, day: string, amount: number, index = 0): Due => ({
      ruleId,
      index,
      day,
      title,
      target: 'expense',
      amount,
      leaves: true,
    });
    mockDue = [
      due(milk, 'Milk', '2026-11-16', 420),
      due(gym, 'Gym', '2026-11-20', 750),
      due(milk, 'Milk', '2026-11-23', 420, 1),
      due(milk, 'Milk', '2026-11-30', 420, 2),
    ];
    await show();
    // P5-C1: a SummaryFigure; the plan note teaches on the first views, said once (D-I).
    expect(screen.getByText('recurring.stillToPayBefore')).toBeTruthy();
    expect(screen.getByText('recurring.planNote')).toBeTruthy();
    // The sum is said once: the "Before" section no longer repeats it (B5 new #3).
    expect(screen.getAllByText('₹2,010')).toHaveLength(1);
    // Milk three times is one line: one occurrence as its value, the run's sum on its line; the gym another.
    // ₹420 twice: Milk's coming-up line and its rule under Spent.
    expect(screen.getAllByText('₹420')).toHaveLength(2);
    expect(screen.queryByText('₹1,260')).toBeNull();
    expect(screen.getByText(/· then 2 more, ₹1,260 in all$/)).toBeTruthy();
    // The first Gym is its line before the month's end; the second its rule, under Spent.
    await fireEvent.press(screen.getAllByText('Gym')[0]!); // two Gyms were just found
    expect(navigate).toHaveBeenLastCalledWith('RuleFormScreen', {ruleId: gym});
  });

  // D-I (P5-C1): after three views the plan note is one chip, "Plans · not in any total", said once.
  // Device pass 2026-12-05 (Moto REC_COMING_UP_SCREEN): the line shows the day in its tile and drops the
  // account (P5-C1), but the row's spoken label stands in for its children, so it must still say both,
  // as Home's row does (P5-H3).
  it('a row says its day and its account to a screen reader, though the line shows neither', async () => {
    setMockTranslations({'recurring.dueA11y': '{{title}}, {{when}}, {{amount}}'});
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    mockDue = [{ruleId: gym, index: 0, day: '2026-11-20', title: 'Gym', target: 'expense', amount: 750, leaves: true}];
    await show();
    const day = formatDisplayDate('2026-11-20', 'dayMonth');
    expect(screen.getAllByLabelText(new RegExp(`^Gym, .*${day}.*HDFC.*, ₹750$`)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/HDFC/)).toBeNull();
  });

  it('after three views the plan note is one chip', async () => {
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    mockDue = [{ruleId: gym, index: 0, day: '2026-11-20', title: 'Gym', target: 'expense', amount: 750, leaves: true}];
    StorageService.setNumber('hint_seen_recurring.planNote', 3);
    await show();
    expect(screen.getAllByText('recurring.plansChip')).toHaveLength(1);
    expect(screen.queryByText('recurring.planNote')).toBeNull();
  });

  // H3 and owner ruling D-L (design audit 2026-12): the hero counts the card bill and says so,
  // and Home's "Spending bills" figure is found here under its own word.
  it('says how much of still to pay is card bills, and the spending bills Home showed', async () => {
    setMockTranslations({
      'recurring.includesCardBills': 'Includes card bills {{amount}}',
      'recurring.spendingBills': 'Spending bills {{amount}}',
    });
    const rent = await seedRule(seed, {title: 'Rent', amount: 18_000, startDate: '2099-01-01'});
    const bill = await seedRule(seed, {title: 'Card bill', amount: 9000, startDate: '2099-01-01'});
    mockDue = [
      {ruleId: rent, index: 0, day: '2026-11-20', title: 'Rent', target: 'expense', amount: 18_000, leaves: true},
      {
        ruleId: bill,
        index: 0,
        day: '2026-11-28',
        title: 'Card bill',
        target: 'transfer',
        amount: 9000,
        leaves: true,
        paysCard: true,
      },
    ];
    await show();
    expect(screen.getAllByText('₹27,000').length).toBeGreaterThan(0);
    // Coming up r2: one quiet sub-line under the figure, as Home's and Reports' (SummaryFigure companion).
    expect(screen.getByText('Includes card bills ₹9,000 · Spending bills ₹18,000')).toBeTruthy();
  });

  it('says nothing about card bills when there are none', async () => {
    const rent = await seedRule(seed, {title: 'Rent', amount: 18_000, startDate: '2099-01-01'});
    mockDue = [
      {ruleId: rent, index: 0, day: '2026-11-20', title: 'Rent', target: 'expense', amount: 18_000, leaves: true},
    ];
    await show();
    expect(screen.queryByText('recurring.includesCardBills')).toBeNull();
  });
});

describe('swiping a coming-up row', () => {
  afterEach(() => {
    mockDue = [];
  });

  const gymDue = (ruleId: string): Due => ({
    ruleId,
    index: 0,
    day: '2099-01-01',
    title: 'Gym',
    target: 'expense',
    amount: 750,
    leaves: true,
  });

  // CU4 (design audit 2026-12): Paid and Skip name the day they act on, so a folded row is not ambiguous.
  it('Paid and Skip name the day they act on', async () => {
    setMockTranslations({'recurring.paidOn': 'Paid {{date}}', 'recurring.skipOn': 'Skip {{date}}'});
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    mockDue = [gymDue(gym)];
    try {
      await show();
      const day = formatDisplayDate('2099-01-01', 'dayMonth');
      expect(screen.getByText(`swipe right: Paid ${day}`)).toBeTruthy();
      expect(screen.getByText(`swipe left: Skip ${day}`)).toBeTruthy();
    } finally {
      setMockTranslations({});
    }
  });

  it('right is Paid: the entry is made today and the rule moves past that day', async () => {
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    mockDue = [gymDue(gym)];
    await show();
    await fireEvent.press(screen.getByText('swipe right: recurring.paidOn'));
    await settle();
    const [made, ...others] = await database.get<Expense>('expenses').query(Q.where('title', 'Gym')).fetch();
    expect(others).toEqual([]);
    expect(made?.amount).toBe(750);
    expect(made?.date.slice(0, 10)).toBe(todayIsoDay());
    expect((await getRuleById(gym))?.nextIndex).toBe(1);
  });

  it('Paid offers a named undo that takes the entry back (H13, D-O)', async () => {
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    mockDue = [gymDue(gym)];
    await show();
    expect(screen.getByText('paid on the swipe')).toBeTruthy();
    await fireEvent.press(screen.getByText('swipe right: recurring.paidOn'));
    await settle();
    expect(screen.getByText(/recurring\.paidUndo/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/recurring\.undoPaying/));
    await settle();
    expect(await database.get('expenses').query(Q.where('title', 'Gym')).fetchCount()).toBe(0);
    expect((await getRuleById(gym))?.nextIndex).toBe(0);
  });

  it('left is Skip: it asks, then the rule moves past that day and nothing is made', async () => {
    const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
    mockDue = [gymDue(gym)];
    await show();
    await fireEvent.press(screen.getByText('swipe left: recurring.skipOn'));
    await settle();
    expect(dialogsSaid()).toEqual(['warning: recurring.skipConfirm']);
    expect(await database.get('expenses').query(Q.where('title', 'Gym')).fetchCount()).toBe(0);
    expect((await getRuleById(gym))?.nextIndex).toBe(1);
  });
});

// P5-L4 (ruling D-J): a move into a card or a loan is paying its bill; between two held accounts it stays a move.
describe('design audit Phase 7: Pay X bill', () => {
  afterEach(() => {
    mockDue = [];
    setMockTranslations({});
  });

  it('a coming-up move into a card reads "Pay <card> bill"; one into a fund still "Move to <fund>"', async () => {
    setMockTranslations({'recurring.payBill': 'Pay {{account}} bill', 'recurring.moveTo': 'Move to {{account}}'});
    const bill = await seedRule(seed, {
      target: 'transfer',
      title: 'Card',
      categoryId: '',
      toAccountId: seed.card,
      amount: 900,
      startDate: '2099-01-01',
    });
    const save = await seedRule(seed, {
      target: 'transfer',
      title: 'Saving',
      categoryId: '',
      toAccountId: seed.fund,
      amount: 500,
      startDate: '2099-01-01',
    });
    const move = (ruleId: string, title: string, amount: number): Due => ({
      ruleId,
      index: 0,
      day: '2026-11-20',
      title,
      target: 'transfer',
      amount,
      leaves: true,
    });
    mockDue = [move(bill, 'Card', 900), move(save, 'Saving', 500)];
    await show();
    // The coming-up line and the rule under Moves both say it.
    expect(screen.getAllByText(/^Pay Amex bill/)).toHaveLength(2);
    expect(screen.queryByText(/Move to Amex|to Amex/)).toBeNull();
    // Coming up r2: the rule under Moves says it as the coming-up line does, no "Move · to".
    expect(screen.getAllByText(/^Move to Index fund/)).toHaveLength(2);
  });
});

/** manual-2026-12 F121, ruling C30: a money-in rule with no note is called by its category. */
it('titles a money-in rule with no note by its category', async () => {
  const income = await services.createCategory('Salary', seed.userId, 'wallet', '#118811', 'income');
  await store.dispatch(fetchCategories());
  await seedRule(seed, {target: 'income', title: '', categoryId: income, startDate: '2099-01-01'});
  await show();
  expect(screen.getByText('Salary')).toBeTruthy();
});

/**
 * Phase 4 review (ruling C30): an untitled rule's coming-up row, its spoken label and the Paid
 * message were blank; each is called by its category now, as Home's row is.
 */
it('calls an untitled rule by its category on its coming-up row and in what Paid says', async () => {
  setMockTranslations({'recurring.dueA11y': '{{title}}, {{when}}, {{amount}}', 'recurring.paidUndo': 'Paid {{title}}'});
  try {
    // An older backup's spending rule with no name (Home's row names it by its category).
    const gym = await services.createCategory('Gym fees', seed.userId, 'dumbbell', '#118811', 'expense');
    await store.dispatch(fetchCategories());
    const fees = await seedRule(seed, {title: 'x', amount: 500, categoryId: gym, startDate: '2099-01-01'});
    // The service no longer makes one; an older backup's row is written as it was.
    await database.write(async () => {
      const rule = await database.get<RecurringRule>('recurring_rules').find(fees);
      await rule.update(r => {
        r.title = '';
      });
    });
    mockDue = [{ruleId: fees, index: 0, day: '2099-01-01', title: '', target: 'expense', amount: 500, leaves: true}];
    await show();
    expect(screen.getAllByLabelText(/^Gym fees, /).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByText('swipe right: recurring.paidOn'));
    await settle();
    expect(screen.getByText('Paid Gym fees')).toBeTruthy();
  } finally {
    mockDue = [];
    setMockTranslations({});
  }
});

/** manual-2026-12 F137, ruling B3: "Before <date>" folds as "Everything that repeats" does. */
it('folds and unfolds the Before section without changing the summary', async () => {
  const gym = await seedRule(seed, {title: 'Gym', amount: 750, startDate: '2099-01-01'});
  mockDue = [{ruleId: gym, index: 0, day: '2026-11-20', title: 'Gym', target: 'expense', amount: 750, leaves: true}];
  try {
    await show();
    const before = screen.getByRole('button', {name: 'recurring.before'});
    expect(screen.getAllByText('Gym')).toHaveLength(2); // the coming-up line and its rule
    await fireEvent.press(before);
    expect(screen.getAllByText('Gym')).toHaveLength(1);
    expect(screen.getAllByText('₹750')).toHaveLength(2); // the summary and the rule's value
    await fireEvent.press(before);
    expect(screen.getAllByText('Gym')).toHaveLength(2);
  } finally {
    mockDue = [];
  }
});

/** manual-2026-12 F139: an occurrence that waits for its amount is listed once, under "needs you". */
it('lists a varying occurrence that needs an amount only under needs you', async () => {
  const bill = await seedRule(seed, {title: 'Electricity', amount: null, startDate: '2099-01-01'});
  mockDue = [
    {ruleId: bill, index: 0, day: '2026-11-20', title: 'Electricity', target: 'expense', amount: null, leaves: true},
  ];
  setRecurringState({
    behind: [],
    asks: [{ruleId: bill, index: 0, day: '2026-11-20', target: 'expense', title: 'Electricity'}],
  });
  try {
    await show();
    // The ask, and the rule under Spent; not a third time under "Before".
    expect(screen.getAllByText('Electricity')).toHaveLength(2);
    expect(screen.getByText(/recurring\.plusVary/)).toBeTruthy(); // the summary still counts it
  } finally {
    mockDue = [];
  }
});
