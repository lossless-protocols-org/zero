/**
 * HOME-1 (QA 2026-11-23): a row swiped open low on the screen showed its
 * Delete under the floating add button, and the tap opened Add instead. The
 * add button now steps aside while any row's swipe actions are open, and
 * comes back when the row closes or goes away.
 */
import React from 'react';
import {act, screen} from '@testing-library/react-native';
import {Animated, StyleSheet, Text} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {AddFab} from '../../../../src/ui/atoms/AddFab';
import {SwipeableRow} from '../../../../src/ui/atoms/SwipeableRow';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
// The screen shown when a row opens; none (no navigator) unless a test sets one.
const mockFocused: {state: unknown} = {state: undefined};
jest.mock('../../../../src/platform/navigationUtils', () => ({
  ...jest.requireActual('../../../../src/platform/navigationUtils'),
  currentNavigationState: () => mockFocused.state,
}));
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
  mockFocused.state = undefined;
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

it('X17 fades out while the list scrolls away, still there for a screen reader, and fades back', async () => {
  const colors = await themeColors();
  // The fade runs on the native driver, so its frames never reach the JS props: what it is asked to do is checked.
  const timing = jest.spyOn(Animated, 'timing');
  const fab = (away: boolean) => (
    <AddFab kind="expense" onPress={jest.fn()} label="Add transaction" colors={colors} scrolledAway={away} />
  );
  const view = await renderWithTheme(fab(false));
  const corner = () => screen.getByTestId('fab-corner', {includeHiddenElements: true});
  await act(async () => view.rerender(fab(true)));
  expect(timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({toValue: 0, duration: 150}));
  expect(corner().props['pointerEvents']).toBe('none');
  // Faded, not removed: display none is only for an open row or the undo strip.
  expect(fabShown()).toBe(true);
  expect(screen.getByLabelText('Add transaction')).toBeTruthy();
  await act(async () => view.rerender(fab(false)));
  expect(timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({toValue: 1, duration: 150}));
  expect(corner().props['pointerEvents']).toBe('auto');
  timing.mockRestore();
});

// F107 (manual 2026-12, I-100): a Debts row left swiped open stays mounted in its tab, and Home's
// add button stayed hidden until the app was killed.
it('shows the add button when the only open row is on another tab', async () => {
  const {NavigationRouteContext} =
    jest.requireActual<typeof import('@react-navigation/native')>('@react-navigation/native');
  const colors = await themeColors();
  const tabs = (focused: string) => ({
    index: focused === 'debts' ? 1 : 0,
    routes: [
      {key: 'home-tab', name: 'HomeTab', state: {index: 0, routes: [{key: 'home', name: 'HomeScreen'}]}},
      {key: 'debts-tab', name: 'DebtsTab', state: {index: 0, routes: [{key: 'debts', name: 'DebtsScreen'}]}},
    ],
  });
  const onScreen = (key: string, child: React.ReactNode) => (
    <NavigationRouteContext.Provider value={{key, name: key}}>{child}</NavigationRouteContext.Provider>
  );
  await renderWithTheme(
    <GestureHandlerRootView>
      {onScreen(
        'debts',
        <SwipeableRow onEdit={jest.fn()} onDelete={jest.fn()} colors={colors}>
          <Text>Lunch</Text>
        </SwipeableRow>,
      )}
      {onScreen('home', <AddFab kind="expense" onPress={jest.fn()} label="Add transaction" colors={colors} />)}
    </GestureHandlerRootView>,
  );
  mockFocused.state = tabs('debts');
  await act(async () => swipeable().onSwipeableWillOpen());
  // The row stays open on Debts; Home is shown again.
  mockFocused.state = tabs('home');
  expect(fabShown()).toBe(true);
  await act(async () => swipeable().onSwipeableWillClose());
});

// F107 under the app's real navigator shape (a stack holding the tabs): the screen a row is opened
// on is the same key the add button on that screen reads, and another tab's button is not held.
it("under a real stack of tabs, a row open on Home hides only Home's add button", async () => {
  const {NavigationContainer, createNavigationContainerRef} =
    jest.requireActual<typeof import('@react-navigation/native')>('@react-navigation/native');
  const {createNativeStackNavigator} = jest.requireActual<typeof import('@react-navigation/native-stack')>(
    '@react-navigation/native-stack',
  );
  const {createBottomTabNavigator} = jest.requireActual<typeof import('@react-navigation/bottom-tabs')>(
    '@react-navigation/bottom-tabs',
  );
  const colors = await themeColors();
  const Stack = createNativeStackNavigator();
  const Tab = createBottomTabNavigator();
  const ref = createNavigationContainerRef<Record<string, undefined>>();
  const Home = () => (
    <GestureHandlerRootView>
      <SwipeableRow onEdit={jest.fn()} onDelete={jest.fn()} colors={colors}>
        <Text>Lunch</Text>
      </SwipeableRow>
      <AddFab kind="expense" onPress={jest.fn()} label="Add transaction" colors={colors} />
    </GestureHandlerRootView>
  );
  const Debts = () => <AddFab kind="expense" onPress={jest.fn()} label="Add debt" colors={colors} />;
  const Tabs = () => (
    <Tab.Navigator>
      <Tab.Screen name="Home" component={Home} />
      <Tab.Screen name="Debts" component={Debts} />
    </Tab.Navigator>
  );
  await renderWithTheme(
    <NavigationContainer ref={ref}>
      <Stack.Navigator>
        <Stack.Screen name="Tabs" component={Tabs} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => jest.runOnlyPendingTimers());
  mockFocused.state = ref.getRootState();
  await act(async () => swipeable().onSwipeableWillOpen());
  expect(fabShown()).toBe(false);
  await act(async () => ref.navigate('Debts'));
  await act(async () => jest.runOnlyPendingTimers());
  const debtsFab = screen.getByLabelText('Add debt', {includeHiddenElements: true});
  let hidden = false;
  for (let node = debtsFab.parent; node; node = node.parent) {
    hidden ||= StyleSheet.flatten(node.props['style'])?.display === 'none';
  }
  expect(hidden).toBe(false);
});
