/**
 * N181 (design audit 2026-12): the Language row is hidden while one language
 * ships (SettingsScreen.test), and comes back as soon as there is a second.
 */
import React from 'react';
import {screen, waitFor} from '@testing-library/react-native';
import {SettingsScreen} from '../../../../../src/features/settings/screens/SettingsScreen';
import {renderInApp} from '../../../../harness/render';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/features/settings/languages', () => ({
  LANGUAGES: [
    {code: 'en', label: 'English'},
    {code: 'de', label: 'Deutsch'},
  ],
}));

it('with two languages the Language row is there', async () => {
  await renderInApp(<SettingsScreen />);
  await waitFor(() =>
    expect(screen.getByRole('button', {name: 'settings.language, settings.currentLanguage'})).toBeTruthy(),
  );
});
