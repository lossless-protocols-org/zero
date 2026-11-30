/** A day of the month as a row's tile (board a-comingup). */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {DayTile} from '../../../../../src/features/recurring/components/DayTile';
import {renderWithTheme} from '../../../../harness/render';

it('shows the day of the month without a leading zero', async () => {
  await renderWithTheme(<DayTile day="2026-11-05" />);
  expect(screen.getByText('5')).toBeTruthy();
});
