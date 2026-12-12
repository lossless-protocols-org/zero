/**
 * O1 (design audit 2026-12): onboarding starts on Welcome. The Splash step
 * repeated Welcome's "Get started" one tap earlier; its tagline is Welcome's
 * subtitle now. The real OnboardingStack, with every other step blank.
 */
import React from 'react';
import {NavigationContainer} from '@react-navigation/native';
import {screen} from '@testing-library/react-native';
import {OnboardingStack} from '../../../src/navigation/OnboardingStack';
import {renderInApp} from '../../harness/render';

jest.mock('react-i18next', () => require('../../harness/mocks/reactI18next'));
jest.mock('../../../src/features/onboarding/screens/ExistingUserScreen', () => ({ExistingUserScreen: () => null}));
jest.mock('../../../src/features/onboarding/screens/PersonalizeScreen', () => ({PersonalizeScreen: () => null}));
jest.mock('../../../src/features/onboarding/screens/PickCategoriesScreen', () => ({PickCategoriesScreen: () => null}));
jest.mock('../../../src/features/onboarding/screens/ChooseCurrencyScreen', () => ({ChooseCurrencyScreen: () => null}));

it('opens on Welcome: its tagline subtitle and its two buttons, with no step before it and no back control', async () => {
  await renderInApp(
    <NavigationContainer>
      <OnboardingStack />
    </NavigationContainer>,
  );
  expect(await screen.findByText('welcome.tagline')).toBeTruthy();
  expect(screen.getAllByRole('button', {name: 'common.getStarted'})).toHaveLength(1);
  expect(screen.getByRole('button', {name: 'backup.iHaveBackup'})).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'common.goBack'})).toBeNull();
  expect(screen.queryByText('splash.tagline')).toBeNull();
});
