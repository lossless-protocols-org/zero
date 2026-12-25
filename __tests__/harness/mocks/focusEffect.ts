import {useEffect} from 'react';

/**
 * React Navigation's screen hooks with no navigator, for a screen or hook
 * rendered alone:
 *
 *   jest.mock('@react-navigation/native', () => ({
 *     ...jest.requireActual('@react-navigation/native'),
 *     ...require('<…>/harness/mocks/focusEffect'),
 *   }));
 */

/** useFocusEffect: a screen is focused once it mounts (for hooks that refetch on focus). */
export const useFocusEffect = (effect: () => void | (() => void)): void => useEffect(effect, [effect]);

/**
 * usePreventRemove: with no stack nothing is ever removed, so there is nothing
 * to hold (a form's discard guard, F143). Its asking is tested under a real
 * stack in unit/ui/hooks/useDiscardGuard.test.tsx and the forms' stack tests.
 */
export const usePreventRemove = (): void => undefined;
