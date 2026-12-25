import {RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View} from 'react-native';
import {AddFab} from '../../../../ui/atoms/AddFab';
import {SegmentedControl} from '../../../../ui/molecules/SegmentedControl';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import React, {useCallback, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {displayCategoryName} from '../../../../i18n/displayNames';
import {navigate} from '../../../../platform/navigationUtils';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {useCategory} from './useCategory';
import {useProFeature} from '../../../../ui/hooks/useProFeature';
import {useSwipeTutorial} from '../../../../ui/hooks/useSwipeTutorial';
import {SwipeTutorialTooltip} from '../../../../ui/atoms/SwipeTutorialTooltip';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import type {CategoryKind} from '../../../../domain/types';
import type {OrderMove} from '../../../../domain/categoryOrder';
import {CategoryData as Category} from '../../../../domain/types';
import {EmptyState} from '../../../../ui/atoms/EmptyState';
import {FlashList, type FlashListRef} from '@shopify/flash-list';

const NO_ANCHOR = {disabled: true};
import {gs, TABS_GAP} from '../../../../ui/globalStyles';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {useDataError} from '../../../../ui/hooks/useDataError';
import {logRejection} from '../../../../platform/errorLog';
import {ReorderList, type ReorderItem} from '../../components/ReorderList';
import {CategoryRow} from '../../components/CategoryRow';
import {ReorderToolbar} from '../../components/ReorderToolbar';

/** A category with its place in its kind's list. */
type ListItem = {key: string; category: Category; isFirst: boolean; isLast: boolean};

const keyExtractor = (item: ListItem): string => item.key;

/**
 * The two kinds of category: the names money comes from and goes to (the thesis, round three).
 * Accounts hold balances, so their groups live on Money and Debts, not here.
 */
type Tab = CategoryKind;

export const CategoryScreen = () => {
  const {
    colors,
    refreshing,
    onRefresh,
    categories,
    incomeCategories,
    handleEdit,
    handleDelete,
    handleArchive,
    handleUnarchive,
    archivedCategories,
    archivedIncomeCategories,
    handleMove,
    handleReorder,
  } = useCategory();
  const {t} = useTranslation();
  // One kind at a time (owner, 2.8): Income no longer hides under a long expense list.
  const [tab, setTab] = useState<Tab>('expense');
  const kind: CategoryKind = tab;
  // Reorder mode (2.8): the same categories as drag handles; every drop is saved.
  const [reordering, setReordering] = useState(false);
  const rows = kind === 'income' ? incomeCategories : categories;
  const canReorder = rows.length > 1;
  const openSwipeableRef = useRef<{close: () => void} | null>(null);
  const {shouldShowTutorial, tutorialRef, dismissTutorial} = useSwipeTutorial({
    screen: 'category',
    itemCount: categories.length,
  });

  const switchTab = useCallback((next: Tab) => {
    setReordering(false);
    setTab(next);
  }, []);

  const listData = useMemo<ListItem[]>(
    () =>
      rows.map((category, i) => ({
        key: category.id,
        category,
        isFirst: i === 0,
        isLast: i === rows.length - 1,
      })),
    [rows],
  );

  const onDelete = useCallback((id: string) => logRejection(handleDelete(id)), [handleDelete]);
  const onArchive = useCallback((id: string) => logRejection(handleArchive(id)), [handleArchive]);
  const archivedRows = kind === 'income' ? archivedIncomeCategories : archivedCategories;
  const reorderItems = useMemo<ReorderItem[]>(
    () => rows.map(c => ({id: c.id, label: displayCategoryName(c.name, t), icon: c.icon ?? '', color: c.color})),
    [rows, t],
  );
  const onReorder = useCallback((ids: string[]) => logRejection(handleReorder(kind, ids)), [handleReorder, kind]);

  const listRef = useRef<FlashListRef<ListItem>>(null);
  const onMove = useCallback(
    (moveKind: CategoryKind, id: string, move: OrderMove) => {
      // Moved to the top from further down: go there to show where it went. The
      // list keeps its offset otherwise (NO_ANCHOR), so the row just vanished
      // from view (Moto, 2026-11-09). Up and down keep it on screen.
      if (move === 'top') {
        listRef.current?.scrollToOffset({offset: 0, animated: true});
      }
      logRejection(handleMove(moveKind, id, move));
    },
    [handleMove],
  );

  const renderCategoryItem = useCallback(
    ({item, index}: {item: ListItem; index: number}) => (
      <CategoryRow
        category={item.category}
        colors={colors}
        onEdit={handleEdit}
        // Every row has its actions: the only income category says why it stays (B2, useCategory).
        onDelete={onDelete}
        onArchive={onArchive}
        onMove={onMove}
        isFirst={item.isFirst}
        isLast={item.isLast}
        openSwipeableRef={openSwipeableRef}
        tutorialSwipeRef={index === 0 && kind === 'expense' ? tutorialRef : undefined}
      />
    ),
    [colors, handleEdit, onDelete, onArchive, onMove, tutorialRef, kind],
  );

  // M14b: archived categories under the list, each a tap away from coming back.
  const ListFooterComponent = useMemo(
    () =>
      archivedRows.length === 0 ? null : (
        <View style={gs.mt15} testID="archived-categories">
          <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb6}>
            {t('categories.archivedHeading')}
          </PrimaryText>
          {archivedRows.map(category => {
            const name = displayCategoryName(category.name, t);
            return (
              <TouchableOpacity
                key={category.id}
                onPress={() => logRejection(handleUnarchive(category.id))}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityLabel={name}
                accessibilityHint={t('categories.unarchiveHint')}
                style={[
                  gs.rounded12,
                  gs.rowCenter,
                  gs.minTouch, // F77: a 48 row, not 12 + one line + 12
                  gs.px14,
                  gs.py12,
                  gs.mb5,
                  {backgroundColor: colors.containerColor},
                ]}>
                <PrimaryText token="body" color={colors.secondaryText} numberOfLines={1} style={gs.flex1}>
                  {name}
                </PrimaryText>
                <PrimaryText token="meta" color={colors.positive}>
                  {t('categories.unarchiveOk')}
                </PrimaryText>
              </TouchableOpacity>
            );
          })}
        </View>
      ),
    [archivedRows, colors, handleUnarchive, t],
  );

  // A failed load is not "no categories yet": the banner says so.
  const categoryError = useDataError(['category']);
  const ListEmptyComponent = useCallback(
    () => (categoryError ? null : <EmptyState colors={colors} type={'Categories'} style={gs.mt30p} />),
    [colors, categoryError],
  );

  const toolbar = (
    <ReorderToolbar
      reordering={reordering}
      canReorder={canReorder}
      onToggle={() => setReordering(r => !r)}
      colors={colors}
    />
  );

  // A second income category is Pro (3.0). Free has exactly one, which the user may rename; it is
  // seeded with the user and repaired if ever archived (categoryService.ensureIncomeCategory).
  const moreIncome = useProFeature('incomeCategories');
  const canAddHere = kind === 'expense' || moreIncome;
  const incomeNote =
    kind === 'income' && !moreIncome ? (
      // B5 §6: teaches for three views, then steps behind an (i).
      <View style={gs.mb10}>
        <HintDisclosure id="categories.incomeFreeNote" text={t('categories.incomeFreeNote')} />
      </View>
    ) : null;

  return (
    <>
      <PrimaryView colors={colors} useSidePadding={false} useBottomPadding={false}>
        <View style={gs.px16}>
          <AppBar variant="tab" title={t('categories.title')} />
          <DataErrorBanner domains={['category']} />
          {/* The Reorder row sits right under the tabs (canvas a-categories); without it, a gap. */}
          <View style={canReorder || reordering ? undefined : styles.underTabs}>
            <SegmentedControl<Tab>
              semantics="tabs"
              options={[
                {key: 'expense', label: t('categories.tabExpense'), count: categories.length},
                {key: 'income', label: t('categories.tabIncome'), count: incomeCategories.length},
              ]}
              value={kind}
              onChange={switchTab}
            />
          </View>
          {incomeNote}
          {toolbar}
        </View>
        {shouldShowTutorial && kind === 'expense' && !reordering ? (
          <SwipeTutorialTooltip onDismiss={dismissTutorial} />
        ) : null}
        {reordering ? (
          <ScrollView contentContainerStyle={[gs.px16, gs.pb100]} showsVerticalScrollIndicator={false}>
            <ReorderList items={reorderItems} colors={colors} onReorder={onReorder} />
          </ScrollView>
        ) : (
          // Unmounted while reordering: kept hidden, every drop re-rendered all its swipeable rows (Moto jank).
          <View style={gs.flex1}>
            <FlashList
              ref={listRef}
              data={listData}
              renderItem={renderCategoryItem}
              keyExtractor={keyExtractor}
              showsVerticalScrollIndicator={false}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
              // Off for a list the user reorders: FlashList keeps the first visible row in
              // place when the data changes, so "Move to top" put the category above the
              // screen and the move looked like it had done nothing (found on the Moto,
              // 2026-11-09). The scroll offset stays where it was instead.
              maintainVisibleContentPosition={NO_ANCHOR}
              ListEmptyComponent={ListEmptyComponent}
              ListFooterComponent={ListFooterComponent}
              contentContainerStyle={{...gs.px16, ...gs.pb100}}
            />
          </View>
        )}
      </PrimaryView>
      {/* Free has one income category (rename it; more come with Pro): no add there without Pro.
          Hidden while reordering: it sat over the last rows' grips. */}
      <AddFab
        kind="category"
        onPress={() => navigate('AddCategoryScreen', kind === 'income' ? {kind: 'income'} : {})}
        label={kind === 'income' ? t('categories.addIncomeCategory') : t('categories.addCategory')}
        colors={colors}
        hidden={reordering || !canAddHere}
      />
    </>
  );
};

const styles = StyleSheet.create({
  // The one gap under a tab row (owner walk 2026-12-12), as Reports' Month and Trends; it was 10.
  underTabs: {marginBottom: TABS_GAP},
});
