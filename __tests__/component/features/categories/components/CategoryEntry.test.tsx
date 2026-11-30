/**
 * Add Category (board a-cat-add): the icon and colour rows always show an
 * icon and a swatch, so their action reads "Change" before anything is
 * picked (CAT-3), never "Choose".
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {CategoryEntry} from '../../../../../src/features/categories/components/CategoryEntry';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

it('CAT-3 a new category’s icon and colour rows say "Change"', async () => {
  await renderInApp(<CategoryEntry kind="expense" />);
  expect(screen.getAllByText('common.change')).toHaveLength(2);
  expect(screen.queryByText('common.choose')).toBeNull();
});
