import React from 'react';
import {View} from 'react-native';
import {PrimaryText} from '../atoms/PrimaryText';
import {Amount} from '../atoms/Amount';
import {useThemeColors} from '../hooks/useThemeColors';
import {gs} from '../globalStyles';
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

/** A heading over a flat list: small, quiet, with its figure at the end (boards a-money, a-debts). */
export const AccountHeadingTitle: React.FC<{label: string; figure?: string; figureColor?: string}> = ({
  label,
  figure,
  figureColor,
}) => {
  const colors = useThemeColors();
  return (
    // At the largest text sizes the figure goes under the heading rather than cutting it to
    // "Frien…" (iOS walk 2026-11-29, IOS-7); each wraps in its turn when longer than the row.
    <View style={[gs.rowBetweenCenter, gs.wrap, gs.mt15, gs.mb8, gs.gap8]}>
      <PrimaryText
        size={12}
        weight="semibold"
        color={colors.secondaryText}
        accessibilityRole="header"
        style={gs.flexShrink}>
        {label}
      </PrimaryText>
      {figure ? (
        <Amount size={12} weight="semibold" color={figureColor ?? colors.primaryText} style={gs.flexShrink}>
          {figure}
        </Amount>
      ) : null}
    </View>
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
            <AccountListRow key={key} {...row} />
          ))}
        </View>
      ))}
  </>
);
