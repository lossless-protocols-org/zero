/**
 * One account or person on Money and Debts (AccountListRow). F124
 * (manual-2026-12, A-063/I-080): a long press opened the person or account
 * instead of the row menu (Edit, Delete, Settle up), because the inner Row had
 * its own onPress: its touchable took the touch, and it has no long press.
 * The tap now goes through the SwipeableRow, as on every other swiping row.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {SheetManager} from 'react-native-actions-sheet';
import type {TestInstance} from 'test-renderer';
import {AccountListRow} from '../../../../src/ui/molecules/AccountListRow';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
const mockSwipe = {enabled: true};
jest.mock('../../../../src/ui/hooks/usePreference', () => ({usePreference: () => mockSwipe.enabled}));

// The gesture/animation mocks schedule frames that must not fire into the next test.
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** The touchable a finger on `instance` reaches first: the nearest element above it that answers a tap. */
const firstTouchable = (instance: TestInstance): Record<string, unknown> => {
  let fiber = instance.unstable_fiber;
  while (fiber) {
    // memoizedProps is the props object React rendered this fiber with.
    const props = fiber.memoizedProps as Record<string, unknown> | null;
    if (typeof props?.['onPress'] === 'function') {
      return props;
    }
    fiber = fiber.return;
  }
  throw new Error('nothing above this element answers a tap');
};

const show = async (onPress = jest.fn()) => {
  await renderWithTheme(
    <GestureHandlerRootView>
      <AccountListRow
        icon="user"
        title="Asha"
        subtitle="Owes you"
        amount="₹500"
        onPress={onPress}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        extraActions={[{name: 'settle', label: 'Settle up', icon: 'handshake', onPress: jest.fn()}]}
      />
    </GestureHandlerRootView>,
  );
  return onPress;
};

describe.each([true, false])('with swipe %s', swipe => {
  beforeEach(() => {
    mockSwipe.enabled = swipe;
  });

  it('opens the row menu with Edit, Delete and Settle up on a long press', async () => {
    const menu = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
    const onPress = await show();
    const touchable = firstTouchable(screen.getByText('Asha'));
    // The element that takes the touch must also answer the long press, or the press wins.
    expect(typeof touchable['onLongPress']).toBe('function');
    await act(() => (touchable['onLongPress'] as () => void)());
    expect(menu).toHaveBeenCalledWith('row-actions-sheet', expect.anything());
    expect(onPress).not.toHaveBeenCalled();
    menu.mockRestore();
  });

  it('still opens the account on a tap, and is one button to a screen reader', async () => {
    const onPress = await show();
    await fireEvent.press(screen.getByText('Asha'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button', {name: 'Asha, Owes you, ₹500'})).toHaveLength(1);
  });
});
