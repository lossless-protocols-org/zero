import {RefreshControl, type NativeScrollEvent, type NativeSyntheticEvent} from 'react-native';
import React, {memo, useCallback, useEffect, useMemo, useRef} from 'react';
import {useTranslation} from 'react-i18next';
import type {SwipeableMethods} from 'react-native-gesture-handler/ReanimatedSwipeable';
import {FlashList, type FlashListRef} from '@shopify/flash-list';
import {displayCategoryName} from '../../../i18n/displayNames';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {flattenDayGroups, type DayListItem} from '../../../ui/groupExpensesByDay';
import {usePreference} from '../../../ui/hooks/usePreference';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useFormatSpend} from '../../../ui/hooks/useFormatSpend';
import {useOpenEntry} from '../../../ui/hooks/useOpenEntry';
import {useToday} from '../../../ui/hooks/useFreshWhileFocused';
import type {ExpenseWithCategory, RefundListRow} from '../../../domain/types';
import {arrangeRows, listSortPreference} from '../listSort';
import {toListRows, type IncomeListInput, type IncomeListItemRow, type ListRow} from '../listRows';
import {useListDeletion} from '../hooks/useListDeletion';
import {SortChip} from './SortChip';
import {ExpenseRow} from './ExpenseRow';
import {RefundRow} from './RefundRow';
import {IncomeRow} from './IncomeRow';
import {DayHeader} from './DayHeader';
import {isIsoDay} from '../../../domain/dates';
import {refundedShown} from '../../../ui/pendingView';

interface TransactionListProps {
  allExpenses: Array<ExpenseWithCategory>;
  /** Refunds dated in the period the list shows; drawn as their own rows. */
  refunds?: readonly RefundListRow[];
  /** How much came back on each expense, for its "refunded" badge. */
  refundedByExpense?: Readonly<Record<string, number>>;
  /** Home (round three, the thesis): the month's money in, drawn in its day and never added to it. */
  incomes?: readonly IncomeListInput[];
  targetDate?: string;
  targetMonth?: string;
  edgeToEdge?: boolean;
  ListHeaderComponent?: React.ReactElement;
  ListEmptyComponent?: React.ReactElement;
  /** Drawn under the last row (the day screen's line about moves). */
  ListFooterComponent?: React.ReactElement;
  /** No day headings: a list of one day, whose total the screen already shows (the day screen). */
  withoutDayHeaders?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentContainerStyle?: {paddingBottom?: number};
  tutorialSwipeRef?: React.RefObject<SwipeableMethods | null>;
  /** Called after each layout commit that has rows on screen (Home's start-up marker). */
  onRowsCommitted?: () => void;
  /** Home and the day screen (2.8): a "Sort" chip under the header and the chosen order. Else by date. */
  sortable?: boolean;
  /** Pro: account names by id (useAccountNames), so each row says "Category · Account". Empty without Pro. */
  accountNames?: ReadonlyMap<string, string>;
  /** The screen's scroll direction for its add button (useFabScroll, X17). */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** A day's header opens that day (owner ruling C25): called with its `YYYY-MM-DD`. */
  onDayPress?: (date: string) => void;
}

type ListItem = DayListItem<ListRow>;

const EMPTY_REFUNDS: readonly RefundListRow[] = [];
const EMPTY_REFUNDED: Readonly<Record<string, number>> = {};
const EMPTY_INCOMES: readonly IncomeListInput[] = [];
const NO_NAMES: ReadonlyMap<string, string> = new Map();

const keyExtractor = (item: ListItem): string => item.key;
// Each shape recycles among its own: a refund and an expense row are different trees.
const getItemType = (item: ListItem): string => (item.type === 'header' ? 'header' : `row:${item.row.kind}`);
/** No row waits in place: a deleted row is hidden, and the app's one undo strip names it (R5). */
const NO_PENDING: ReadonlySet<string> = new Set();

/** FlashList v2 anchors on the first visible row by default; this list moves to the top instead. */
const NO_ANCHOR = {disabled: true};

/**
 * One flat FlashList of day headers and rows (S7, v2.7.1). The previous
 * shape rendered every row of a day inside one list item, so the list could
 * only recycle whole days and each day kept its own undo state — and a
 * second swipe-delete within a day cancelled the first (M4). A deleted row is
 * hidden and the app's one undo host names it (ui/context/UndoContext, R5).
 */
const TransactionListComponent: React.FC<TransactionListProps> = ({
  allExpenses,
  refunds = EMPTY_REFUNDS,
  refundedByExpense = EMPTY_REFUNDED,
  incomes = EMPTY_INCOMES,
  targetDate,
  targetMonth,
  edgeToEdge = false,
  ListHeaderComponent,
  ListEmptyComponent,
  ListFooterComponent,
  withoutDayHeaders = false,
  refreshing,
  onRefresh,
  contentContainerStyle,
  tutorialSwipeRef,
  onRowsCommitted,
  sortable = false,
  accountNames = NO_NAMES,
  onScroll,
  onDayPress,
}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  // Read once here and handed to every row, so rows subscribe to nothing (audit 2026-11-08 §8.3).
  const formatAmount = useFormatAmount();
  const formatSpend = useFormatSpend();
  const chosenSort = usePreference(listSortPreference);
  const sort = sortable ? chosenSort : 'date';
  const openSwipeableRef = useRef<{close: () => void} | null>(null);
  const listRef = useRef<FlashListRef<ListItem>>(null);
  // A new order starts at the top (found on the Moto and the iPhone, 2026-11-09:
  // a re-sort landed wherever the row in view now sat, often the month's end).
  // The list no longer anchors on a row (NO_ANCHOR below): on the Moto
  // FlashList's anchoring correction came after this scroll and undid it.
  const shownSort = useRef(sort);
  useEffect(() => {
    if (shownSort.current === sort) {
      return undefined;
    }
    shownSort.current = sort;
    const frame = requestAnimationFrame(() => listRef.current?.scrollToOffset({offset: 0, animated: false}));
    return () => cancelAnimationFrame(frame);
  }, [sort]);

  // Expenses and the period's refunds as one signed list (refunds negative): day headers net.
  // Money in rides along at amount 0, so a day's spent figure never counts it.
  const rows = useMemo(
    () =>
      toListRows(allExpenses, refunds, refundedByExpense, incomes, category => displayCategoryName(category.name, t)),
    [allExpenses, refunds, refundedByExpense, incomes, t],
  );
  const {hidden, remove} = useListDeletion({targetMonth, targetDate, refunds, rows});

  // An entry a recurring rule made asks "this one or the rule?" first (Pro, P9).
  const {openExpense, openIncome, showsRepeat} = useOpenEntry();
  const handleEdit = useCallback(
    (expense: ExpenseWithCategory) => {
      void openExpense({id: String(expense.id), recurringId: expense.recurringId});
    },
    [openExpense],
  );
  const handleOpenIncome = useCallback(
    (income: IncomeListItemRow) => {
      void openIncome({id: income.id, recurringId: income.recurringId});
    },
    [openIncome],
  );

  // A-22: a day header's words ("Today", "Yesterday") depend on today, not only on the rows: a new
  // day (midnight, or a return from the background) names them again even when no row changed.
  const today = useToday();
  const groupedData = useMemo(
    () => arrangeRows(rows, sort, row => (row.category?.name ? displayCategoryName(row.category.name, t) : '')),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- today: arrangeRows → groupExpensesByDay → formatCalendar writes "Today" from the clock
    [rows, sort, t, today],
  );
  const listData: ListItem[] = useMemo(() => {
    const items = flattenDayGroups(groupedData, NO_PENDING, hidden);
    return withoutDayHeaders ? items.filter(item => item.type !== 'header') : items;
  }, [groupedData, hidden, withoutDayHeaders]);

  const renderItem = useCallback(
    ({item}: {item: ListItem}) => {
      if (item.type === 'header') {
        // A day of money in alone says what came in, in green; otherwise its spent figure, as always.
        const spent = formatSpend(item.total);
        // "₹52 · in ₹2": a day with money in says what came in beside what it spent (board a-home).
        const spend = item.onlyIncome
          ? {text: t('money.inAmount', {amount: formatAmount(item.received)}), isBack: true}
          : item.received > 0
            ? {...spent, text: [spent.text, t('home.dayIn', {amount: formatAmount(item.received)})].join(' · ')}
            : spent;
        // One stop said in words (H16, F108): the day and what it did, never the name and a bare figure apart.
        const received = formatAmount(item.received);
        const spoken = item.onlyIncome
          ? t('home.dayInA11y', {day: item.label, received})
          : spent.isBack
            ? item.received > 0
              ? t('home.dayBackInA11y', {day: item.label, back: spent.text, received})
              : t('home.dayBackA11y', {day: item.label, back: spent.text})
            : item.received > 0
              ? t('home.dayA11y', {day: item.label, spent: spent.text, received})
              : t('home.daySpentA11y', {day: item.label, spent: spent.text});
        return (
          <DayHeader
            date={item.date}
            // Only a day opens: a category-sort header's key is not a date (NOTICED, S5a).
            onPress={isIsoDay(item.date) ? onDayPress : undefined}
            label={item.label}
            spend={spend.text}
            isBack={spend.isBack}
            colors={colors}
            edgeToEdge={edgeToEdge}
            accessibilityLabel={spoken}
          />
        );
      }
      if (item.row.kind === 'income') {
        return (
          <IncomeRow
            income={item.row}
            colors={colors}
            onOpen={handleOpenIncome}
            onDelete={remove}
            openSwipeableRef={openSwipeableRef}
            edgeToEdge={edgeToEdge}
            dayLabel={item.dayLabel}
            showRepeat={showsRepeat}
            t={t}
            formatAmount={formatAmount}
            accountName={accountNames.get(item.row.accountId)}
          />
        );
      }
      if (item.row.kind === 'refund') {
        return (
          <RefundRow
            refund={item.row}
            colors={colors}
            onDelete={remove}
            openSwipeableRef={openSwipeableRef}
            edgeToEdge={edgeToEdge}
            dayLabel={item.dayLabel}
            t={t}
            formatAmount={formatAmount}
          />
        );
      }
      return (
        <ExpenseRow
          // HOME-026 (A6): a refund waiting on the undo strip leaves the row's "refunded" note at once.
          expense={
            hidden.size === 0
              ? item.row
              : {...item.row, refunded: refundedShown(String(item.row.id), item.row.refunded, refunds, hidden)}
          }
          colors={colors}
          onEdit={handleEdit}
          onDelete={remove}
          openSwipeableRef={openSwipeableRef}
          edgeToEdge={edgeToEdge}
          tutorialSwipeRef={item.isFirstRow ? tutorialSwipeRef : undefined}
          dayLabel={item.dayLabel}
          t={t}
          formatAmount={formatAmount}
          showRepeat={showsRepeat}
          accountName={accountNames.get(item.row.accountId ?? '')}
        />
      );
    },
    [
      colors,
      edgeToEdge,
      handleEdit,
      handleOpenIncome,
      remove,
      tutorialSwipeRef,
      t,
      formatAmount,
      formatSpend,
      showsRepeat,
      accountNames,
      onDayPress,
      hidden,
      refunds,
    ],
  );

  const refreshControl = useMemo(
    () => (onRefresh ? <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} /> : undefined),
    [refreshing, onRefresh],
  );

  // Title and Amount are one list with no heading: the chip keeps the gap a heading would give
  // (Moto, 2026-11-09: the first row sat flush under the chip).
  const startsWithRow = listData[0] !== undefined && listData[0].type !== 'header';
  // The sort chip sits under the screen's own header, once there is something to sort.
  const header = useMemo(
    () =>
      sortable && rows.length > 1 ? (
        <>
          {ListHeaderComponent}
          <SortChip edgeToEdge={edgeToEdge} spaced={startsWithRow} />
        </>
      ) : (
        ListHeaderComponent
      ),
    [sortable, rows.length, ListHeaderComponent, edgeToEdge, startsWithRow],
  );

  return (
    <FlashList
      ref={listRef}
      data={listData}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      getItemType={getItemType}
      ListHeaderComponent={header}
      ListEmptyComponent={ListEmptyComponent}
      ListFooterComponent={ListFooterComponent}
      refreshControl={refreshControl}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={contentContainerStyle}
      onCommitLayoutEffect={listData.length > 0 ? onRowsCommitted : undefined}
      maintainVisibleContentPosition={NO_ANCHOR}
      onScroll={onScroll}
      scrollEventThrottle={onScroll ? 16 : undefined}
    />
  );
};

export const TransactionList = memo(TransactionListComponent);
