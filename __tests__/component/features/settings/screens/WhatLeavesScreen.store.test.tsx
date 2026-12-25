import React from 'react';
import {screen} from '@testing-library/react-native';
import {nextStoreAnswer, resetEntitlement} from '../../../../harness/mocks/entitlement';
import {refreshEntitlement} from '../../../../../src/pro/entitlementStore';
import {nativeBilling} from '../../../../../src/pro/billing';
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

describe('B120 (audit 2026-12-24): a billing module is there, as in every Android build', () => {
  afterEach(() => resetEntitlement());

  // The GitHub (foss) build registers a module too; it answers every question "noStore".
  it('once it has said there is no store, the row does not speak of buying Pro', async () => {
    nextStoreAnswer({}, {kind: 'unknown', reason: 'noStore'});
    await refreshEntitlement(nativeBilling);
    await renderInApp(<WhatLeavesScreen />);
    expect(screen.getByText('settings.whatLeavesRowStore')).toBeTruthy();
    expect(screen.queryByText('settings.whatLeavesRowStorePro')).toBeNull();
  });

  it('a store that could not say for another reason is still a store', async () => {
    nextStoreAnswer({}, {kind: 'unknown', reason: 'NETWORK_ERROR'});
    await refreshEntitlement(nativeBilling);
    await renderInApp(<WhatLeavesScreen />);
    expect(screen.getByText('settings.whatLeavesRowStorePro')).toBeTruthy();
  });
});
