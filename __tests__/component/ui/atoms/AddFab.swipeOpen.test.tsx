/**
 * HOME-1 (QA 2026-11-23): a row swiped open low on the screen showed its
 * Delete under the floating add button, and the tap opened Add instead. The
 * add button now steps aside while any row's swipe actions are open, and
 * comes back when the row closes or goes away.
 */
import React from 'react';
import {act, screen} from '@testing-library/react-native';
import {StyleSheet, Text} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {AddFab} from '../../../../src/ui/atoms/AddFab';
import {SwipeableRow} from '../../../../src/ui/atoms/SwipeableRow';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
// Swipe actions on, unless a test turns them off (Settings → Swipe actions).
const mockSwipePref = {on: true};
jest.mock('../../../../src/ui/hooks/usePreference', () => ({usePreference: () => mockSwipePref.on}));

interface SwipeCallbacks {
  onSwipeableWillOpen: () => void;
  onSwipeableWillClose: () => void;
}
// The gesture is not under test: the container is its content, and keeps the callbacks the row gave it.
const mockSwipe: {latest: SwipeCallbacks | null} = {latest: null};
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: ReactActual.forwardRef((props: SwipeCallbacks & {children: React.ReactNode}, _ref) => {
      mockSwipe.latest = props;
      return props.children;
    }),
  };
});

// The gesture/animation mocks schedule frames that must not fire into the next test.
beforeEach(() => {
  mockSwipePref.on = true;
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

/** Whether the add button's corner is drawn (FabCorner hides it with display none). */
const fabShown = (): boolean => {
  const button = screen.getByLabelText('Add transaction', {includeHiddenElements: true});
  for (let node = button.parent; node; node = node.parent) {
    if (StyleSheet.flatten(node.props['style'])?.display === 'none') {
      return false;
    }
  }
  return true;
};

/** The swipe container's own callbacks, as the gesture calls them. */
const swipeable = (): SwipeCallbacks => {
  if (!mockSwipe.latest) {
    throw new Error('no swipe container rendered');
  }
  return mockSwipe.latest;
};

const show = async (withRow: boolean) => {
  const colors = await themeColors();
  return renderWithTheme(tree(withRow, colors));
};

const tree = (withRow: boolean, colors: Awaited<ReturnType<typeof themeColors>>) => (
  <GestureHandlerRootView>
    {withRow ? (
      <SwipeableRow onEdit={jest.fn()} onDelete={jest.fn()} colors={colors}>
        <Text>Lunch</Text>
      </SwipeableRow>
    ) : null}
    <AddFab kind="expense" onPress={jest.fn()} label="Add transaction" colors={colors} />
  </GestureHandlerRootView>
);

it('HOME-1 the add button steps aside while a row is swiped open, and comes back when it closes', async () => {
  await show(true);
  expect(fabShown()).toBe(true);
  await act(async () => swipeable().onSwipeableWillOpen());
  expect(fabShown()).toBe(false);
  await act(async () => swipeable().onSwipeableWillClose());
  expect(fabShown()).toBe(true);
});

it('HOME-1 a row removed while open (Delete) does not keep the add button away', async () => {
  const view = await show(true);
  await act(async () => swipeable().onSwipeableWillOpen());
  expect(fabShown()).toBe(false);
  await act(async () => view.rerender(<></>));
  await show(false);
  expect(fabShown()).toBe(true);
});

it('a row left open when swipe is turned off in Settings does not keep the add button away', async () => {
  const colors = await themeColors(); // before the render: `screen` follows the latest one
  const view = await renderWithTheme(tree(true, colors));
  await act(async () => swipeable().onSwipeableWillOpen());
  expect(fabShown()).toBe(false);
  // The row now draws without a swipe container, so nothing will ever call its close.
  mockSwipePref.on = false;
  await act(async () => view.rerender(tree(true, colors)));
  expect(fabShown()).toBe(true);
});
