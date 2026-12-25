/**
 * The name step (design audit 2026-12): O5, return on the name field submits
 * as Continue does; O8, the line under the title says where the name is
 * shown (Settings only, D-E: no greeting) and the field says what it wants;
 * O9, a back control.
 */
import React from 'react';
import {fireEvent, screen, waitFor} from '@testing-library/react-native';
import {PersonalizeScreen} from '../../../../../src/features/onboarding/screens/PersonalizeScreen';
import {goBack, navigate} from '../../../../../src/platform/navigationUtils';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({
  ...jest.requireActual('../../../../../src/platform/navigationUtils'),
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

beforeEach(() => jest.clearAllMocks());

it('return on the name field goes on, as Continue does', async () => {
  await renderInApp(<PersonalizeScreen />);
  const field = screen.getByPlaceholderText('personalize.namePlaceholder');
  await fireEvent.changeText(field, 'Ada');
  await fireEvent(field, 'submitEditing');
  await waitFor(() => expect(navigate).toHaveBeenCalledWith('PickCategoriesScreen'));
});

it('return on an empty field does nothing', async () => {
  await renderInApp(<PersonalizeScreen />);
  await fireEvent(screen.getByPlaceholderText('personalize.namePlaceholder'), 'submitEditing');
  expect(navigate).not.toHaveBeenCalled();
});

it('says where the name is shown, and has a way back', async () => {
  await renderInApp(<PersonalizeScreen />);
  expect(screen.getByRole('header', {name: 'personalize.heading'})).toBeTruthy();
  expect(screen.getByText('personalize.nameNote')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'common.goBack'}));
  expect(goBack).toHaveBeenCalledTimes(1);
});

it('focuses the name field when the step opens', async () => {
  await renderInApp(<PersonalizeScreen />);
  expect(screen.getByPlaceholderText('personalize.namePlaceholder').props['autoFocus']).toBe(true);
});

it('keeps Continue off for a name of only spaces', async () => {
  await renderInApp(<PersonalizeScreen />);
  await fireEvent.changeText(screen.getByPlaceholderText('personalize.namePlaceholder'), '   ');
  expect(screen.getByRole('button', {name: 'common.continue'}).props['accessibilityState']).toMatchObject({
    disabled: true,
  });
});
