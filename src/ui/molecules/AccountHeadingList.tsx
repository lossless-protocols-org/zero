import React from 'react';
import {View} from 'react-native';
import {useThemeColors} from '../hooks/useThemeColors';
import {SectionHeader} from './SectionHeader';
import {AccountListRow, type AccountListRowProps} from './AccountListRow';

/** One heading of the owner's ("Bank", "Friends") with its subtotal and its rows. */
export interface AccountHeading {
  key: string;
  label: string;
  /** The heading's subtotal, formatted; the rows under it add up to it. */
  subtotal: string;
  subtotalColor?: string;
  rows: ReadonlyArray<AccountListRowProps & {key: string}>;
}

/**
 * A heading over a flat list, with its figure at the end (boards a-money,
 * a-debts): a SectionHeader (X14). `note` is words in the figure's place (A9).
 */
export const AccountHeadingTitle: React.FC<{label: string; figure?: string; figureColor?: string; note?: string}> = ({
  label,
  figure,
  figureColor,
  note,
}) => {
  const colors = useThemeColors();
  return (
    <SectionHeader title={label} trailing={figure} trailingColor={figureColor ?? colors.primaryText} note={note} />
  );
};

/**
 * Accounts (and, on Debts, people) under the owner's headings, flat (owner
 * rule 2026-11-21: lists are as simple as Home). The order of headings and of
 * rows is the caller's. A heading with no row is not drawn.
 */
export const AccountHeadingList: React.FC<{headings: readonly AccountHeading[]}> = ({headings}) => (
  <>
    {headings
      .filter(heading => heading.rows.length > 0)
      .map(heading => (
        <View key={heading.key} testID={`heading-${heading.key}`}>
          <AccountHeadingTitle label={heading.label} figure={heading.subtotal} figureColor={heading.subtotalColor} />
          {heading.rows.map(({key, ...row}) => (
            // Every card in the list is one height: its line is one line below 1.3× (owner walk 2026-12-12).
            <AccountListRow key={key} {...row} />
          ))}
        </View>
      ))}
  </>
);
