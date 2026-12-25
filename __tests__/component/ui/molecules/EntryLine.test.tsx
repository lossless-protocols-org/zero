/** One line of an entry form (boards a-add, a-add-in, a-refund): a label, the choice, a tap to change it. */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {EntryLine} from '../../../../src/ui/molecules/EntryLine';
import {renderWithTheme} from '../../../harness/render';

it('shows the label and the choice, and a tap opens the choice', async () => {
  const onPress = jest.fn();
  await renderWithTheme(<EntryLine label="Account" value="Northwind" onPress={onPress} />);
  expect(screen.getByText('Account')).toBeTruthy();
  expect(screen.getByText('Northwind')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Account, Northwind'}));
  expect(onPress).toHaveBeenCalledTimes(1);
});
