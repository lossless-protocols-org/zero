import React from 'react';
import {screen} from '@testing-library/react-native';
import {renderInApp} from '../../../../harness/render';
import {WhatLeavesScreen} from '../../../../../src/features/settings/screens/WhatLeavesScreen';

jest.mock('../../../../../src/pro/storeInBuild', () => ({storeInBuild: true}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

// E-15 (owner 2026-12-14): a build with a store says the store also knows whether Pro was bought.
it('a store build says the store knows of the install and of a Pro purchase', async () => {
  await renderInApp(<WhatLeavesScreen />);
  expect(screen.getByText('settings.whatLeavesRowStorePro')).toBeTruthy();
  expect(screen.queryByText('settings.whatLeavesRowStore')).toBeNull();
});
