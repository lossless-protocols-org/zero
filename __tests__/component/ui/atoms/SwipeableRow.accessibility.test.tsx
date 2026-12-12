/**
 * M29 (v2.7.1): a row read as three fragments, and its edit/delete actions
 * sat on a view marked `accessible={false}` — unreachable from the VoiceOver
 * rotor. The row is now one element with a summary label and the actions.
 */
import React from 'react';
import {act, fireEvent, isHiddenFromAccessibility, screen} from '@testing-library/react-native';
import {Text} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {SheetManager} from 'react-native-actions-sheet';
import {SwipeableRow} from '../../../../src/ui/atoms/SwipeableRow';
import {renderWithTheme, themeColors} from '../../../harness/render';
import {handlerOf} from '../../../harness/handlers';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
const mockSwipe = {enabled: true};
jest.mock('../../../../src/ui/hooks/usePreference', () => ({usePreference: () => mockSwipe.enabled}));

// The gesture/animation mocks schedule frames that must not fire into the next test.
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const show = async () => {
  const onEdit = jest.fn();
  const onDelete = jest.fn();
  await renderWithTheme(
    <GestureHandlerRootView>
      <SwipeableRow
        onEdit={onEdit}
        onDelete={onDelete}
        colors={await themeColors()}
        accessibilityLabel="Lunch, ₹12, Food, 5 Oct">
        <Text>Lunch</Text>
        <Text>₹12</Text>
      </SwipeableRow>
    </GestureHandlerRootView>,
  );
  return {row: screen.getByLabelText('Lunch, ₹12, Food, 5 Oct'), onEdit, onDelete};
};

describe.each([true, false])('with swipe %s', swipe => {
  beforeEach(() => {
    mockSwipe.enabled = swipe;
  });

  it('is one element with the summary and both actions, which work', async () => {
    const {row, onEdit, onDelete} = await show();
    expect(row.props['accessible']).toBe(true);
    expect(row.props['accessibilityActions'].map((a: {name: string}) => a.name)).toEqual(['edit', 'delete']);
    await fireEvent(row, 'accessibilityAction', {nativeEvent: {actionName: 'delete'}});
    await fireEvent(row, 'accessibilityAction', {nativeEvent: {actionName: 'edit'}});
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
});

it('hides the swipe buttons from assistive tech: the row already carries their actions', async () => {
  mockSwipe.enabled = true;
  await show();
  const swipeButtons = ['common.edit', 'common.delete'].map(label =>
    screen.getByLabelText(label, {includeHiddenElements: true}),
  );
  for (const button of swipeButtons) {
    expect(isHiddenFromAccessibility(button)).toBe(true);
  }
  expect(screen.queryByLabelText('common.edit')).toBeNull();
});

// F101 (manual-2026-12, I-028): accessibilityElementsHidden only hides a view's children on iOS, so each
// closed action was still an element (Edit, Edit, Delete, Delete under every row).
it('exposes no closed swipe action to screen readers, only the row’s actions', async () => {
  mockSwipe.enabled = true;
  await show();
  for (const label of ['common.edit', 'common.delete']) {
    for (const host of screen.getAllByLabelText(label, {includeHiddenElements: true})) {
      expect(host.props['accessible']).toBe(false);
    }
  }
});

it('draws the swipe action icons only once the row starts opening (2.7.1 gate: cold-scroll jank)', async () => {
  mockSwipe.enabled = true;
  await show();
  const drawnInside = (label: string) =>
    screen.getByLabelText(label, {includeHiddenElements: true}).queryAll(() => true).length;
  // Closed rows carry no icons: on Android each SVG icon is a bitmap upload on the first scroll.
  expect([drawnInside('common.edit'), drawnInside('common.delete')]).toEqual([0, 0]);
  // The drag is native (it cannot run under jest): call the handler the gesture library calls.
  const startDrag = handlerOf<['left' | 'right']>(screen.getByText('Lunch'), 'onSwipeableOpenStartDrag');
  await act(() => startDrag('left'));
  expect(drawnInside('common.edit')).toBeGreaterThan(0);
  expect(drawnInside('common.delete')).toBeGreaterThan(0);
});

describe.each([true, false])('long-press with swipe %s', swipe => {
  // A row with no extra actions (a refund row): the long-press must still open its menu.
  it('opens the edit/delete menu even with no extra actions', async () => {
    mockSwipe.enabled = swipe;
    const menu = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
    await show();
    const onLongPress = handlerOf<[]>(screen.getByText('Lunch'), 'onLongPress');
    await act(() => onLongPress());
    expect(menu).toHaveBeenCalledWith('row-actions-sheet', expect.anything());
    menu.mockRestore();
  });
});

// X18 (design audit 2026-12): a tap on an expense, category or Free debt row did nothing; only a
// swipe or a long-press reached the row. The row now opens on a tap, for touch and screen readers.
describe.each([true, false])('tap with swipe %s', swipe => {
  const showPressable = async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <GestureHandlerRootView>
        <SwipeableRow onEdit={jest.fn()} onPress={onPress} colors={await themeColors()} accessibilityLabel="Lunch, ₹12">
          <Text>Lunch</Text>
        </SwipeableRow>
      </GestureHandlerRootView>,
    );
    return onPress;
  };

  it('opens the row on a tap, and the row is a button', async () => {
    mockSwipe.enabled = swipe;
    const onPress = await showPressable();
    await fireEvent.press(screen.getByText('Lunch'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', {name: 'Lunch, ₹12'})).toBeTruthy();
  });

  it('opens the row from a screen reader’s activate', async () => {
    mockSwipe.enabled = swipe;
    const onPress = await showPressable();
    await fireEvent(screen.getByLabelText('Lunch, ₹12'), 'accessibilityAction', {
      nativeEvent: {actionName: 'activate'},
    });
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

it('a tap on an open row closes it rather than opening the entry', async () => {
  mockSwipe.enabled = true;
  const onPress = jest.fn();
  await renderWithTheme(
    <GestureHandlerRootView>
      <SwipeableRow onEdit={jest.fn()} onPress={onPress} colors={await themeColors()} accessibilityLabel="Lunch, ₹12">
        <Text>Lunch</Text>
      </SwipeableRow>
    </GestureHandlerRootView>,
  );
  const willOpen = handlerOf<['left' | 'right']>(screen.getByText('Lunch'), 'onSwipeableWillOpen');
  await act(() => willOpen('left'));
  await fireEvent.press(screen.getByText('Lunch'));
  expect(onPress).not.toHaveBeenCalled();
});

describe('H13 (D-O): a swipe right that acts at once', () => {
  const showActing = async (editOnSwipe: boolean) => {
    mockSwipe.enabled = true;
    const onEdit = jest.fn();
    await renderWithTheme(
      <GestureHandlerRootView>
        <SwipeableRow
          onEdit={onEdit}
          onDelete={jest.fn()}
          editOnSwipe={editOnSwipe}
          colors={await themeColors()}
          accessibilityLabel="Rent, ₹15,000">
          <Text>Rent</Text>
        </SwipeableRow>
      </GestureHandlerRootView>,
    );
    return {onEdit, open: handlerOf<['left' | 'right']>(screen.getByText('Rent'), 'onSwipeableOpen')};
  };

  it('runs the left action once the row opens to the right, without a second tap', async () => {
    const {onEdit, open} = await showActing(true);
    await act(() => open('right'));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('a tap on the action while the row closes does not run it a second time', async () => {
    const {onEdit, open} = await showActing(true);
    await act(() => open('right'));
    handlerOf<[]>(screen.getByLabelText('common.edit', {includeHiddenElements: true}), 'onPress')();
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('acts again on the next swipe once the row has closed', async () => {
    const {onEdit, open} = await showActing(true);
    await act(() => open('right'));
    const closed = handlerOf<['left' | 'right']>(screen.getByText('Rent'), 'onSwipeableClose');
    await act(() => closed('right'));
    await act(() => open('right'));
    expect(onEdit).toHaveBeenCalledTimes(2);
  });

  it('a swipe left still only shows its action', async () => {
    const {onEdit, open} = await showActing(true);
    await act(() => open('left'));
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('other rows keep the two-step swipe', async () => {
    const {onEdit, open} = await showActing(false);
    await act(() => open('right'));
    expect(onEdit).not.toHaveBeenCalled();
  });
});
