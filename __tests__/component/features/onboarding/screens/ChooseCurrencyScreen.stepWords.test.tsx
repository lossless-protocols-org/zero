/**
 * P5-O1 (design audit 2026-12, Phase 7 text load): the category and currency
 * steps carried a filler subtitle under their heading ("Select the ones you
 * want to track", "Select the currency you use daily"). The heading says it;
 * the subtitles are gone. (Merging five steps into three is the owner's call.)
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {ChooseCurrencyScreen} from '../../../../../src/features/onboarding/screens/ChooseCurrencyScreen';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({
  ...jest.requireActual('../../../../../src/platform/navigationUtils'),
  navigate: jest.fn(),
  goBack: jest.fn(),
}));
// The step listens for its own opening (fix run F1, F10); no stack is mounted here.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({addListener: () => () => undefined}),
}));

it('the currency step has its heading and no subtitle', async () => {
  await renderInApp(<ChooseCurrencyScreen />);
  expect(screen.getByText('chooseCurrency.heading')).toBeTruthy();
  expect(screen.queryByText('chooseCurrency.subtitle')).toBeNull();
});
