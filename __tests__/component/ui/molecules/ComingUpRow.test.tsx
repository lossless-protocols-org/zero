/**
 * A plan on Home (board a-home, thesis P6): its title, "Category · when ·
 * account" and amount, said as not yet happened; a tap opens it; it swipes
 * only when Paid and Skip apply (board a-swipe).
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {ComingUpRow} from '../../../../src/ui/molecules/ComingUpRow';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/atoms/SwipeableRow', () => {
  const {Text, View} = require('react-native');
  return {
    SwipeableRow: (props: {children: React.ReactNode; editLabel?: string; deleteLabel?: string}) => (
      <View>
        {props.children}
        <Text>{`swipes: ${props.editLabel ?? ''} / ${props.deleteLabel ?? ''}`}</Text>
      </View>
    ),
  };
});

const row = (more: Partial<React.ComponentProps<typeof ComingUpRow>> = {}) => (
  <ComingUpRow
    title="Netflix"
    detail="Subscriptions · tomorrow · Jupiter"
    amount="₹199"
    icon="tv"
    iconColor="#3D9090"
    onPress={jest.fn()}
    {...more}
  />
);

it('draws the plan and opens it on a tap', async () => {
  const onPress = jest.fn();
  await renderWithTheme(row({onPress}));
  expect(screen.getByText('Netflix')).toBeTruthy();
  expect(screen.getByText('Subscriptions · tomorrow · Jupiter')).toBeTruthy();
  expect(screen.getByText('₹199')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'home.comingUpA11y'}));
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/^swipes:/)).toBeNull();
});

it('swipes right to Paid and left to Skip when they apply', async () => {
  await renderWithTheme(row({onPaid: jest.fn(), onSkip: jest.fn()}));
  expect(screen.getByText('swipes: recurring.paid / recurring.skip')).toBeTruthy();
});
