/**
 * Money in on Home swipes like a spent row (fix run F1: F74 I-074, owner
 * ruling B6): a swipe offers Edit and Delete, Edit opens it, Delete hands its
 * id to the list's delete; a tap still opens it. Before, the row had no swipe
 * and a left swipe was read as a tap.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import type {TFunction} from 'i18next';
import {IncomeRow} from '../../../../../src/features/spending/components/IncomeRow';
import type {IncomeListItemRow} from '../../../../../src/features/spending/listRows';
import {renderWithTheme, themeColors} from '../../../../harness/render';

// The gesture itself is SwipeableRow's suite: here a row is its content and the actions a swipe reveals.
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {Pressable, Text, View} = require('react-native');
  return {
    SwipeableRow: (props: {
      children: React.ReactNode;
      onPress?: () => void;
      onEdit?: () => void;
      onDelete?: () => void;
    }) => (
      <View>
        <Pressable onPress={props.onPress}>{props.children}</Pressable>
        {props.onEdit ? (
          <Pressable accessibilityRole="button" onPress={props.onEdit}>
            <Text>swipe edit</Text>
          </Pressable>
        ) : null}
        {props.onDelete ? (
          <Pressable accessibilityRole="button" onPress={props.onDelete}>
            <Text>swipe delete</Text>
          </Pressable>
        ) : null}
      </View>
    ),
  };
});

const t = ((key: string) => key) as unknown as TFunction; // keys stand in for copy here
const pay: IncomeListItemRow = {
  kind: 'income',
  id: 'in1',
  date: '2026-11-03',
  amount: 0,
  received: 50000,
  title: 'November pay',
  categoryId: 'i1',
  accountId: 'a1',
};

it('offers Edit and Delete on a swipe like a spent row', async () => {
  const onOpen = jest.fn();
  const onDelete = jest.fn();
  await renderWithTheme(
    <IncomeRow
      income={pay}
      colors={await themeColors()}
      onOpen={onOpen}
      onDelete={onDelete}
      openSwipeableRef={{current: null}}
      edgeToEdge
      dayLabel="3 Nov"
      showRepeat={false}
      t={t}
      formatAmount={String}
    />,
  );
  await fireEvent.press(screen.getByText('swipe edit'));
  expect(onOpen).toHaveBeenCalledWith(pay);
  await fireEvent.press(screen.getByText('swipe delete'));
  expect(onDelete).toHaveBeenCalledWith('in1');
  await fireEvent.press(screen.getByText('November pay'));
  expect(onOpen).toHaveBeenCalledTimes(2);
});
