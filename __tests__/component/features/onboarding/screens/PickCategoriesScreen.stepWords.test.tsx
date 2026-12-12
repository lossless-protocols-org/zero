/**
 * P5-O1 (design audit 2026-12, Phase 7 text load): the category and currency
 * steps carried a filler subtitle under their heading ("Select the ones you
 * want to track", "Select the currency you use daily"). The heading says it;
 * the subtitles are gone. (Merging five steps into three is the owner's call.)
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {PickCategoriesScreen} from '../../../../../src/features/onboarding/screens/PickCategoriesScreen';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({
  ...jest.requireActual('../../../../../src/platform/navigationUtils'),
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

it('the category step has its heading and no subtitle', async () => {
  await renderInApp(<PickCategoriesScreen />);
  expect(screen.getByText('onboarding.heading')).toBeTruthy();
  expect(screen.queryByText('onboarding.subtitle')).toBeNull();
});
