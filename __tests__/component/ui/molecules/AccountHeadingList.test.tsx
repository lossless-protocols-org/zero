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

// Jest's own window is at 2× (large text); the one-line test sets the default size.
const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 2};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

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
  // P4-C4 (design audit 2026-12), F27 (manual-2026-12): a row subtitle takes two lines below 1.3× and
  // all it needs above it, with the whole text in the row's spoken label.
  expect(screen.getByText('Owes you · Last entry Nov 2').props['numberOfLines']).toBeUndefined();
  expect(screen.getByLabelText('Asha, Owes you · Last entry Nov 2, ₹1,000')).toBeTruthy();
});

// Owner walk 2026-12-12: every card in a Money or Debts list is the same height. At the default size a
// row's subtitle is one line (and a direction note sits under the amount); the large-text rule above holds.
it('draws every row subtitle on one line at the default text size', async () => {
  mockWindow.fontScale = 1;
  try {
    await renderInApp(
      <AccountHeadingList
        headings={[
          {
            key: 'Cards',
            label: 'Cards',
            subtotal: '₹100',
            rows: [
              {
                key: 'a',
                title: 'HDFC Millennia credit card',
                tag: {label: 'Needs you', tone: 'attention'},
                subtitle: 'Bill ₹11,718 on 12 Jan',
                amount: '₹76,282',
                amountNote: 'you owe',
                icon: 'credit-card',
                onPress: () => undefined,
              },
            ],
          },
        ]}
      />,
    );
    expect(screen.getByText('Bill ₹11,718 on 12 Jan').props['numberOfLines']).toBe(1);
    // Device feedback 2026-12-12: a long name took a second line and made its card taller; with its
    // "Needs you" tag beside it, it is one line ending in "…", the tag inline and never squeezed.
    expect(screen.getByText('HDFC Millennia credit card').props['numberOfLines']).toBe(1);
    expect(flat(screen.getByTestId('row-tag').props['style']).flexShrink).toBe(0);
    expect(screen.getByText('you owe')).toBeTruthy();
  } finally {
    mockWindow.fontScale = 2;
  }
});
