/**
 * Fix run F1, F13 (I-301, owner ruling A10): before onboarding, zero:// links are off, so on iOS
 * a widget tap (zero://quick) only opened Welcome. It now shows the quick-add sheet's "finish
 * setting up" card over Welcome, as Android's own window does; any other link changes nothing.
 * The real OnboardingStack, with every step but Welcome blank.
 */
import React from 'react';
import {Linking} from 'react-native';
import {NavigationContainer} from '@react-navigation/native';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {OnboardingStack} from '../../../src/navigation/OnboardingStack';
import {renderInApp} from '../../harness/render';

jest.mock('react-i18next', () => require('../../harness/mocks/reactI18next'));
jest.mock('../../../src/features/onboarding/screens/ExistingUserScreen', () => ({ExistingUserScreen: () => null}));
jest.mock('../../../src/features/onboarding/screens/PersonalizeScreen', () => ({PersonalizeScreen: () => null}));
jest.mock('../../../src/features/onboarding/screens/PickCategoriesScreen', () => ({PickCategoriesScreen: () => null}));
jest.mock('../../../src/features/onboarding/screens/ChooseCurrencyScreen', () => ({ChooseCurrencyScreen: () => null}));

/** Every 'url' listener (the navigator subscribes too), as the OS would call them. */
const linkListeners = new Set<(event: {url: string}) => void>();
const openLink = (url: string) => linkListeners.forEach(listener => listener({url}));

beforeEach(() => {
  linkListeners.clear();
  jest.spyOn(Linking, 'addEventListener').mockImplementation((_type, listener) => {
    const handler = listener as (event: {url: string}) => void; // the 'url' event is the only one asked for
    linkListeners.add(handler);
    return {remove: () => linkListeners.delete(handler)} as unknown as ReturnType<typeof Linking.addEventListener>; // what cleanup calls
  });
});
afterEach(() => jest.restoreAllMocks());

const mount = () =>
  renderInApp(
    <NavigationContainer>
      <OnboardingStack />
    </NavigationContainer>,
  );

// Module state: the launch link is read once per run, so the cold start goes first.
it('a quick-add link that launched zero before onboarding shows the finish-setting-up card', async () => {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('zero://quick?kind=expense&categoryId=abc');
  await mount();
  expect(await screen.findByText('quickAdd.notReady')).toBeTruthy();
  expect(screen.getByText('welcome.tagline')).toBeTruthy();
});

it('a quick-add link that arrives on Welcome shows the card, and Open zero puts it away', async () => {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  await mount();
  expect(screen.queryByText('quickAdd.notReady')).toBeNull();

  await act(async () => openLink('zero://quick?kind=income'));
  expect(screen.getByText('quickAdd.notReady')).toBeTruthy();
  expect(screen.getByText('quickAdd.incomeTitle')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', {name: 'quickAdd.openZero'}));
  expect(await screen.findByText('welcome.tagline')).toBeTruthy();
  await act(async () => new Promise(resolve => setTimeout(resolve, 400))); // the card's exit motion
  expect(screen.queryByText('quickAdd.notReady')).toBeNull();
});

it('any other link before onboarding still leaves Welcome as it is', async () => {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  await mount();
  await act(async () => openLink('zero://add'));
  await act(async () => openLink('zero://quickly'));
  expect(screen.queryByText('quickAdd.notReady')).toBeNull();
  expect(screen.getByText('welcome.tagline')).toBeTruthy();
});
