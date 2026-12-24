import React, {useCallback, useMemo, useState} from 'react';
import {TouchableOpacity, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {EmptyState} from '../atoms/EmptyState';
import {Icon} from '../atoms/Icons';
import {AccountHeadingTitle} from './AccountHeadingList';
import {AccountEntryRow} from './AccountEntryRow';
import {FigureLine, FigureNote, FigureRule} from './FigureLines';
import {useThemeColors} from '../hooks/useThemeColors';
import {useFormatAmount} from '../hooks/useFormatAmount';
import {useCurrentPeriod} from '../hooks/useMonthStartDay';
import type {AccountView, ShownEntry} from '../hooks/usePersonDetail';
import {useUndo} from '../context/UndoContext';
import {withoutPending} from '../pendingView';
import {formatBalance, signedAmount} from '../accountWords';
import {formatCalendar, formatDisplayDate, formatMonthLabel, getMonthNames} from '../../platform/dateFormat';
import type {AccountEntry} from '../../data/services/netWorthService';
import {formatDate, toDayKey} from '../../domain/dates';
import {fromMoneyUnits, toMoneyUnits} from '../../domain/money';
import {gs} from '../globalStyles';

/** FlashList v2 anchors on the first visible row by default; this list opens at the top instead (F148). */
const NO_ANCHOR = {disabled: true};

/** Rows shown before "Earlier … · N more". */
const FIRST_ROWS = 15;

/** The period's name: "November" for a month from the 1st, its days otherwise. */
const monthNameOf = (period: {start: string; next: string}): string =>
  Number(period.start.slice(8, 10)) === 1
    ? (getMonthNames()[Number(period.start.slice(5, 7)) - 1] ?? formatMonthLabel(period))
    : formatMonthLabel(period);

/**
 * The rows shown before the fold: the first FIRST_ROWS, then the rest of the
 * last one's day, so a day is never cut (F161): its header sums the whole
 * day, and what "Earlier · N more" opens is earlier.
 */
const firstRowsOf = (rows: readonly ShownEntry[]): readonly ShownEntry[] => {
  const last = rows[FIRST_ROWS - 1];
  if (!last) {
    return rows;
  }
  const day = toDayKey(last.entry.date);
  let end = FIRST_ROWS;
  while (end < rows.length && toDayKey(rows[end]?.entry.date ?? '') === day) {
    end += 1;
  }
  return rows.slice(0, end);
};

const sumUnits = (values: readonly number[]): number =>
  fromMoneyUnits(values.reduce((sum, value) => sum + toMoneyUnits(value), 0));

/**
 * One line of the entries list: a day's heading with what the day did, a row,
 * the title over the older rows, or the line that closes them (A4).
 */
type ListItem =
  | {type: 'day'; key: string; label: string; figure: string}
  | {type: 'row'; key: string; row: ShownEntry}
  | {type: 'title'; key: string; label: string}
  | {type: 'close'; key: string; label: string; figure: string};

/**
 * What the account held when the period began, as one line: the table opens with it and "Earlier
 * entries" closes with it, so the two always say the same (B160). On a card or a loan it is said in
 * what-you-owe terms: paid past zero it "Owed you" (N-79), and the figure carries no sign either way.
 */
const startLineOf = (
  start: number,
  owedTerms: boolean,
  onDay: string,
  formatAmount: (amount: number) => string,
  t: TFunction,
): {label: string; figure: string} =>
  owedTerms
    ? {
        label: t(start > 0 ? 'accounts.owedYouOn' : 'accounts.youOwedOn', {date: onDay}),
        figure: formatAmount(Math.abs(start)),
      }
    : {label: t('accounts.onDay', {date: onDay}), figure: formatBalance(formatAmount, start)};

/** Rows by day, newest first, each day headed by its label and what its rows did. */
const itemsOf = (
  rows: readonly ShownEntry[],
  labelOf: (day: string) => string,
  figureOf: (rows: readonly ShownEntry[]) => string,
): ListItem[] => {
  const groups: Array<{day: string; rows: ShownEntry[]}> = [];
  for (const row of rows) {
    const day = toDayKey(row.entry.date);
    const last = groups[groups.length - 1];
    if (last && last.day === day) {
      last.rows.push(row);
    } else {
      groups.push({day, rows: [row]});
    }
  }
  return groups.flatMap(({day, rows: dayRows}): ListItem[] => [
    {type: 'day', key: `day:${day}`, label: labelOf(day), figure: figureOf(dayRows)},
    ...dayRows.map(row => ({type: 'row' as const, key: `${row.entry.kind}:${row.entry.id}`, row})),
  ]);
};

const keyOf = (item: ListItem): string => item.key;
const typeOf = (item: ListItem): string => (item.type === 'row' ? `row:${item.row.entry.kind}` : item.type);

/** The month so far as the account of its change (thesis F7, S4), or since the start when priced. */
const PeriodTable: React.FC<{view: AccountView; owedTerms: boolean}> = ({view, owedTerms}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const p = view.period;
  const today = formatDate(undefined);
  if (view.priced) {
    return (
      <View style={[gs.rounded12, gs.px14, gs.py12, {backgroundColor: colors.containerColor}]} testID="account-period">
        <FigureLine label={t('accounts.opening')} figure={formatBalance(formatAmount, p.opening)} />
        {p.received !== 0 ? (
          <FigureLine
            label={t('accounts.incomeLine')}
            figure={signedAmount(formatAmount, p.received)}
            color={colors.positive}
          />
        ) : null}
        {p.spent !== 0 ? (
          <FigureLine label={t('accounts.spentWord')} figure={signedAmount(formatAmount, -p.spent)} />
        ) : null}
        <FigureLine label={t('accounts.movesLine')} figure={signedAmount(formatAmount, p.moves)} />
        <FigureLine label={t('accounts.valueChange')} figure={signedAmount(formatAmount, p.revaluations)} />
        <FigureRule colors={colors} />
        <FigureLine label={t('accounts.balance')} figure={formatBalance(formatAmount, p.end)} bold />
      </View>
    );
  }
  // P5-A1: a month with nothing in it says so in one line, naming every total as nil (thesis S4).
  // D16: a person has only moves, so a person's quiet month names moves with them, not account totals.
  // F132 (B19): "nothing in it" is no rows, not rows that net to zero, which keep the table.
  if (view.entries.length === 0) {
    return (
      <View testID="account-period">
        <PrimaryText token="meta" color={colors.secondaryText}>
          {view.type === null ? t('accounts.personPeriodAllNil') : t('accounts.periodAllNil')}
        </PrimaryText>
      </View>
    );
  }
  // D1 (rulings D-B, D-O): on a card or a loan every term reads in what-you-owe terms, its sign turned.
  const turn = owedTerms ? -1 : 1;
  const onDay = formatDisplayDate(view.after ?? today, 'dayMonth');
  // A person has only moves (getPersonPeriod): Money in, Spent and Unexplained would always read ₹0 (P5-A1).
  const person = view.type === null;
  return (
    <View style={[gs.rounded12, gs.px14, gs.py12, {backgroundColor: colors.containerColor}]} testID="account-period">
      {/* N-79: paid past zero it "Owed you", the figure with no sign, as the last line says "Owes you now". */}
      <FigureLine {...startLineOf(p.start, owedTerms, onDay, formatAmount, t)} />
      {person ? null : (
        <FigureLine
          label={t('accounts.incomeLine')}
          figure={signedAmount(formatAmount, turn * p.received)}
          color={owedTerms ? undefined : colors.positive}
        />
      )}
      {person ? null : (
        <FigureLine label={t('accounts.spentWord')} figure={signedAmount(formatAmount, -turn * p.spent)} />
      )}
      {/* P5-L4 (D-J): turned, the figure is moves out less moves in, so owed terms name it that way. */}
      <FigureLine
        label={owedTerms ? t('accounts.movesLineOwed') : t('accounts.movesLine')}
        figure={signedAmount(formatAmount, turn * p.moves)}
      />
      {/* D16 (ruling D-J words): a person has only moves; the other totals are said once to be none (S4). */}
      {person ? <FigureNote colors={colors} text={t('accounts.personNoOtherTotals')} /> : null}
      {person ? null : (
        <FigureLine label={t('accounts.unexplained')} figure={signedAmount(formatAmount, turn * p.adjustments)} />
      )}
      {p.grossAdjustments !== 0 ? (
        <FigureNote colors={colors} text={t('accounts.grossLine', {amount: formatAmount(p.grossAdjustments)})} />
      ) : null}
      <FigureRule colors={colors} />
      <FigureLine
        label={t('accounts.changeWord')}
        figure={signedAmount(formatAmount, turn * sumUnits([p.end, -p.start]))}
        bold
      />
      {/* ACC-007: in the head's words (D-B): paid past zero it "Owes you now", the figure positive. */}
      {owedTerms ? (
        <FigureLine
          label={p.end > 0 ? t('accounts.owesYouNow') : t('accounts.youOweNow')}
          figure={formatAmount(Math.abs(p.end))}
          bold
        />
      ) : null}
    </View>
  );
};

interface AccountDetailListProps {
  view: AccountView;
  /** The figure and its actions (AccountHead). */
  head: React.ReactNode;
  /** Under the head, above the month (Pro's card-or-loan offer on a 2.8 tally). */
  aboveTable?: React.ReactNode;
  /** After the rows (a priced account's Opening). */
  footer?: React.ReactNode;
  canShowOlder: boolean;
  showOlder: () => void;
  /** A row's tap and swipe right. */
  onOpen: (entry: AccountEntry) => void;
  /** A row's swipe left; undefined: the row does not delete by swipe. */
  onDeleteOf: (entry: AccountEntry) => (() => void) | undefined;
  /** A person's rows name the account the money went through; false where accounts are not shown (Free). */
  throughAccount?: boolean;
  /** Room under the last row for a floating button. */
  roomBelow?: boolean;
}

/**
 * The body of an account's or a person's screen (design audit 2026-12, D7:
 * one person screen for Free and Pro): the head, the month so far, and the
 * entries by day with what each day did, the earlier ones on ask. A card or
 * a loan reads in what-you-owe terms (D1); a person keeps signed figures with
 * "below zero = you owe".
 */
export const AccountDetailList: React.FC<AccountDetailListProps> = ({
  view: readView,
  head,
  aboveTable,
  footer,
  canShowOlder,
  showOlder,
  onOpen,
  onDeleteOf,
  throughAccount = true,
  roomBelow = false,
}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const period = useCurrentPeriod();
  const [showAll, setShowAll] = useState(false);
  const today = formatDate(undefined);
  const person = readView.type === null;
  const owedTerms = readView.side === 'owed' && !person;
  const turn = owedTerms ? -1 : 1;

  // A delete waiting on the undo strip (R5, D-N, A6): its row, its refunds and its figures are out at once.
  const {hidden} = useUndo();
  const view = useMemo(() => withoutPending(readView, hidden), [readView, hidden]);
  const shown = useMemo(() => (showAll ? view.entries : firstRowsOf(view.entries)), [view, showAll]);
  const items = useMemo((): ListItem[] => {
    const figureOf = (rows: readonly ShownEntry[]) =>
      signedAmount(formatAmount, turn * sumUnits(rows.map(row => row.effect)));
    // A5: one day label everywhere: Today, Yesterday, else the weekday and day, the year only for another year.
    const inPeriod = itemsOf(shown, formatCalendar, figureOf);
    if (view.older === null || view.older.length === 0) {
      return inPeriod;
    }
    // Before the period: every row still opens where it is edited (audit H4, thesis P7). A4, ruling
    // D-J: "Earlier · N more", closed by what was there when the period began, as the table opens.
    const onDay = formatDisplayDate(view.after ?? today, 'dayMonth');
    return [
      ...inPeriod,
      {type: 'title', key: 'title:older', label: t('accounts.earlierMore', {count: view.older.length})},
      ...itemsOf(view.older, formatCalendar, figureOf),
      {type: 'close', key: 'close:older', ...startLineOf(view.period.start, owedTerms, onDay, formatAmount, t)},
    ];
  }, [view, shown, formatAmount, today, t, turn, owedTerms]);

  const renderItem = useCallback(
    ({item}: {item: ListItem}) => {
      if (item.type === 'row') {
        return (
          <AccountEntryRow
            entry={item.row.entry}
            effect={item.row.effect}
            count={item.row.count}
            onPress={() => onOpen(item.row.entry)}
            onEdit={() => onOpen(item.row.entry)}
            onDelete={onDeleteOf(item.row.entry)}
            throughAccount={throughAccount}
            owedTerms={owedTerms}
          />
        );
      }
      if (item.type === 'close') {
        return (
          <View style={gs.mt6} testID="account-close-older">
            <FigureLine label={item.label} figure={item.figure} bold />
          </View>
        );
      }
      return <AccountHeadingTitle label={item.label} figure={item.type === 'day' ? item.figure : undefined} />;
    },
    [onOpen, onDeleteOf, throughAccount, owedTerms],
  );

  const moreCount = view.entries.length - shown.length;
  const opening = view.priced && view.period.opening !== 0;
  /** PeriodTable's one-line quiet month: no rows in the period (a priced account always draws its table). */
  const quiet = !view.priced && view.entries.length === 0;

  return (
    <FlashList
      data={items}
      renderItem={renderItem}
      keyExtractor={keyOf}
      getItemType={typeOf}
      showsVerticalScrollIndicator={false}
      // F148: FlashList v2 anchors on the first visible row; a re-read (back from Move) opens at the top.
      maintainVisibleContentPosition={NO_ANCHOR}
      contentContainerStyle={roomBelow ? gs.pb100 : gs.pb20}
      ListHeaderComponent={
        <>
          {head}
          {aboveTable}
          <AccountHeadingTitle
            label={view.priced ? t('accounts.sinceStart') : t('accounts.periodSoFar', {month: monthNameOf(period)})}
            // A person's figures keep their sign; a card's or a loan's read as owed (D1), so no legend.
            // A9: the legend is words, a quiet note, not a figure.
            // F158: no legend over a month with no figures (the quiet line).
            note={person && !quiet ? t('accounts.belowZeroOwe') : undefined}
          />
          <PeriodTable view={view} owedTerms={owedTerms} />
          {/* F158: one empty message. A quiet month already says so in the table's one line. */}
          {view.entries.length === 0 && !opening && view.priced ? (
            <EmptyState
              colors={colors}
              type="Transactions"
              message={person ? t('accounts.personNoEntries') : t('accounts.noEntries')}
            />
          ) : null}
        </>
      }
      ListFooterComponent={
        <>
          {moreCount > 0 ? (
            <TouchableOpacity
              onPress={() => setShowAll(true)}
              accessibilityRole="button"
              style={[gs.rowCenter, gs.justifyEnd, gs.gap4, gs.minTouch, gs.mt4]}>
              <PrimaryText token="meta" weight="medium">
                {view.priced
                  ? t('accounts.earlierMore', {count: moreCount})
                  : t('accounts.earlierInMore', {month: monthNameOf(period), count: moreCount})}
              </PrimaryText>
              <Icon name="chevron-down" size={14} color={colors.primaryText} />
            </TouchableOpacity>
          ) : null}
          {moreCount === 0 && canShowOlder && view.older === null ? (
            <TouchableOpacity
              onPress={showOlder}
              accessibilityRole="button"
              style={[gs.rowCenter, gs.justifyEnd, gs.gap4, gs.minTouch, gs.mt4]}>
              <PrimaryText token="meta" weight="medium">
                {t('accounts.earlierEntries')}
              </PrimaryText>
              <Icon name="chevron-down" size={14} color={colors.primaryText} />
            </TouchableOpacity>
          ) : null}
          {/* F129: only once every row of the month is shown; with more folded, the button comes first. */}
          {moreCount === 0 && view.older !== null && view.older.length === 0 ? (
            <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt15}>
              {t('accounts.nothingBefore', {month: monthNameOf(period)})}
            </PrimaryText>
          ) : null}
          {footer}
        </>
      }
    />
  );
};
