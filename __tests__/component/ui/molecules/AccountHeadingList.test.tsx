/**
 * The heading and rows of Money and Debts (boards a-money, a-debts) at the largest text size
 * (iOS walk 2026-11-29, IOS-7): a heading cut to "Frien…" beside its figure, and subtitles cut to
 * "Bill on Dec 1…" and "Last entry N…". The text now wraps where the row has room for it. Jest has
 * no layout, so these pin what lets it: no one-line limit, and a heading row that can wrap.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {AccountHeadingList} from '../../../../src/ui/molecules/AccountHeadingList';
import {renderInApp} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const flat = (style: unknown) => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

it('a heading and its figure wrap rather than cutting the heading short', async () => {
  await renderInApp(
    <AccountHeadingList
      headings={[
        {
          key: 'Friends',
          label: 'Friends',
          subtotal: 'you owe ₹400 · owed to you ₹1,000',
          rows: [
            {
              key: 'asha',
              title: 'Asha',
              subtitle: 'Owes you · Last entry Nov 2',
              amount: '₹1,000',
              icon: 'user',
              onPress: () => undefined,
            },
          ],
        },
      ]}
    />,
  );
  const label = screen.getByText('Friends');
  expect(label.props['numberOfLines']).toBeUndefined();
  expect(flat(label.parent?.props['style']).flexWrap).toBe('wrap'); // the row the heading and its figure share
  expect(screen.getByText('Owes you · Last entry Nov 2').props['numberOfLines']).toBeUndefined();
});
