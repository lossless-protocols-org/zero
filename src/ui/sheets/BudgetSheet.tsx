import {TouchableOpacity, View, type LayoutChangeEvent} from 'react-native';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {displayCategoryName} from '../../i18n/displayNames';
import {SheetManager, SheetProps, ScrollView} from 'react-native-actions-sheet';
import {useThemeColors} from '../hooks/useThemeColors';
import {useAskDiscard} from '../hooks/useDiscardGuard';
import {CustomBottomSheet} from '../molecules/CustomBottomSheet';
import {PrimaryButton} from '../atoms/PrimaryButton';
import {AmountInput} from '../atoms/AmountInput';
import {ToggleRow} from '../molecules/ToggleRow';
import {PrimaryText} from '../atoms/PrimaryText';
import {CategoryContainer} from '../molecules/CategoryContainer';
import {useFormatAmount} from '../hooks/useFormatAmount';
import {Icon} from '../atoms/Icons';
import {createAmountSchema} from '../../i18n/validationSchema';
import {gs} from '../globalStyles';
import {logRejection} from '../../platform/errorLog';

import {RowInsetContext} from '../rowInset';
import type {BudgetScopeList, BudgetScopeOption} from '../../domain/budgetScopes';

/** The overall budget's chip id (its scope's categoryId is ''). */
const OVERALL_ID = 'overall';
/** Fewer scopes than this wrap in sight; more scroll sideways (B6). */
const WRAP_BELOW = 12;
/** Kept in sight under the amount field when the body scrolls to it (S-004). */
const FIELD_ROOM = 8;

/**
 * N-64: what the sheet held when the person chose Keep editing. The sheet is shown again with
 * the same payload, and that showing opens with it; any other showing ignores it.
 */
interface KeptDraft {
  payload: SheetProps<'budget-sheet'>['payload'];
  scopeId: string;
  amount: string;
  everyMonth: boolean;
}
let keptDraft: KeptDraft | null = null;

export const BudgetSheet: React.FC<SheetProps<'budget-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const payloadScopes = props.payload?.scopes;
  const scopes: BudgetScopeList = useMemo(
    () => payloadScopes ?? [{categoryId: '', name: t('sheets.scopeOverall'), isRecurring: true}],
    [payloadScopes, t],
  );
  // Read at the first render, cleared once mounted (a double render in development reads it twice).
  const [kept] = useState(() => (keptDraft !== null && keptDraft.payload === props.payload ? keptDraft : null));
  useEffect(() => {
    keptDraft = null;
  }, []);
  const [scopeId, setScopeId] = useState(kept?.scopeId ?? props.payload?.initialCategoryId ?? '');
  const scope = scopes.find(s => s.categoryId === scopeId) ?? scopes[0];

  const [amount, setAmount] = useState(kept ? kept.amount : scope.currentAmount ? String(scope.currentAmount) : '');
  const [everyMonth, setEveryMonth] = useState(kept ? kept.everyMonth : scope.isRecurring);
  // N-64: unsaved when the fields differ from the chosen scope's stored budget (a scope switch alone resets them).
  const changed =
    amount !== (scope.currentAmount ? String(scope.currentAmount) : '') || everyMonth !== scope.isRecurring;
  // Save and Remove leave on purpose: no question when the sheet is gone.
  const leavingOnPurpose = useRef(false);

  const currencyCode = props.payload?.currencyCode;
  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const parsedAmount = Number.parseFloat(amount);
  const [firstIssue] = amountSchema.issues(parsedAmount);
  const isValid = amount.length > 0 && firstIssue === undefined;
  const amountError = amount.length > 0 ? firstIssue?.message : undefined;

  const handleScopeChange = useCallback((next: BudgetScopeOption) => {
    setScopeId(next.categoryId);
    setAmount(next.currentAmount ? String(next.currentAmount) : '');
    setEveryMonth(next.isRecurring);
  }, []);

  // Close first, then save, as Remove does (I-038): the save may show a dialog or a toast, and
  // on iOS one shown while the sheet's Modal is still going away froze the app.
  const handleSave = useCallback(() => {
    leavingOnPurpose.current = isValid;
    const hidden = SheetManager.hide(props.sheetId);
    if (!isValid) {
      return;
    }
    const categoryId = scope.categoryId || undefined;
    // The chain is logged as a whole, so a callback that throws (now or in a future caller) is never lost.
    logRejection(hidden.then(() => props.payload?.onSave?.(parsedAmount, everyMonth, categoryId)));
  }, [props, isValid, parsedAmount, everyMonth, scope.categoryId]);

  // Close first, then hand over: a recurring budget asks "this month or onward" in a dialog, and
  // on iOS a dialog shown while the sheet's Modal is still going away froze the app (I-038).
  // `hide` resolves once the Modal is dismissed.
  const handleRemove = useCallback(() => {
    const {isRecurring, categoryId} = scope;
    leavingOnPurpose.current = true;
    logRejection(
      SheetManager.hide(props.sheetId).then(() => props.payload?.onRemove?.(isRecurring, categoryId || undefined)),
    );
  }, [props, scope]);

  // N-64: a tap outside, a swipe down, Back or Close with unsaved changes asks the screens' question. The
  // library calls onClose only once the sheet's Modal is gone (iOS: after its dismissal), so the
  // dialog never meets a sheet still going away (I-038). Keep editing shows the sheet again, with
  // what was typed, once the dialog has faded (useAskDiscard).
  const askDiscard = useAskDiscard();
  const handleClose = useCallback(() => {
    const onPurpose = leavingOnPurpose.current;
    leavingOnPurpose.current = false;
    if (onPurpose || !changed) {
      return;
    }
    const draft: KeptDraft = {payload: props.payload, scopeId: scope.categoryId, amount, everyMonth};
    logRejection(
      askDiscard().then(discard => {
        if (discard !== false) {
          return;
        }
        keptDraft = draft;
        logRejection(SheetManager.show('budget-sheet', {payload: draft.payload}));
      }),
    );
  }, [changed, props.payload, scope.categoryId, amount, everyMonth, askDiscard]);

  // S-004: the field takes focus as the sheet opens, and the number pad then shrinks the body. With
  // a few rows of chips above it the field was left below the fold, under Save, and the amount was
  // typed unseen. Whenever the body's room or the field's place changes, the body shows the field.
  // Second attempt: the library's scroll view puts a scroll back while the sheet is not at rest
  // (opening, or shifting for the pad: its use-worklet-scrollable.js), and on the iPhone the
  // layouts come while it still moves, so the scroll asked for here was undone. The sheet says when
  // it is at rest (100), and the body shows the field again then.
  //
  // S-013: the body now rests scrolled while the pad is up. Every way of closing sends the pad
  // away, so the body grew while the sheet slid off, iOS pulled the scroll back into range from
  // inside that layout pass, and the library's scroll worklet answered the scroll event on the
  // main thread (the sheet is not at rest, so it puts the old offset back) and threw: the app
  // closed. From the moment the library says it is about to close, the body keeps the height it
  // has, so the pad leaving cannot resize it and no scroll event comes, and nothing here asks for
  // a scroll again. A new opening of the same sheet starts over.
  const bodyRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const bodyHeight = useRef(0);
  const fieldBottom = useRef(0);
  const closing = useRef(false);
  const [heldHeight, setHeldHeight] = useState<number>();
  const showField = useCallback(() => {
    if (!closing.current && bodyHeight.current > 0 && fieldBottom.current > 0) {
      bodyRef.current?.scrollTo({y: Math.max(0, fieldBottom.current - bodyHeight.current), animated: false});
    }
  }, []);
  const handleBeforeClose = useCallback(() => {
    closing.current = true;
    if (bodyHeight.current > 0) {
      setHeldHeight(bodyHeight.current);
    }
  }, []);
  const handleOpen = useCallback(() => {
    closing.current = false;
    setHeldHeight(undefined);
  }, []);
  const bodyStyle = useMemo(
    () => (heldHeight === undefined ? gs.flexShrink : [gs.flexShrink, {height: heldHeight}]),
    [heldHeight],
  );
  const handleBodyLayout = useCallback(
    ({nativeEvent: {layout}}: LayoutChangeEvent) => {
      bodyHeight.current = layout.height;
      showField();
    },
    [showField],
  );
  const handlePosition = useCallback(
    (percent: number) => {
      if (percent === 100) {
        showField();
      }
    },
    [showField],
  );
  const handleFieldLayout = useCallback(
    ({nativeEvent: {layout}}: LayoutChangeEvent) => {
      fieldBottom.current = layout.y + layout.height + FIELD_ROOM;
      showField();
    },
    [showField],
  );

  const isOverall = scope.categoryId === '';
  const monthLabel = props.payload?.monthLabel;

  // B9: a scope with a budget says it on its chip ("Food · ₹3,000") and in its label.
  const chipCategories = useMemo(
    () =>
      scopes.map(option => ({
        id: option.categoryId || OVERALL_ID,
        name: option.name,
        icon: option.icon,
        color: option.color,
      })),
    [scopes],
  );
  const wordsOf = useCallback(
    (chip: {id?: string}) => {
      const option = scopes.find(s => (s.categoryId || OVERALL_ID) === chip.id);
      if (!option?.currentAmount) {
        return undefined;
      }
      const name = displayCategoryName(option.name, t);
      const budget = formatAmount(option.currentAmount);
      return {
        text: t('sheets.scopeChip', {name, amount: budget}),
        label: t('sheets.scopeChipA11y', {name, amount: budget}),
      };
    },
    [scopes, t, formatAmount],
  );
  const chips = (nowrap: boolean) => (
    <CategoryContainer
      categories={chipCategories}
      selectedCategories={[{id: scope.categoryId || OVERALL_ID, name: scope.name}]}
      toggleCategorySelection={chip => {
        const next = scopes.find(s => (s.categoryId || OVERALL_ID) === chip.id);
        if (next) {
          handleScopeChange(next);
        }
      }}
      colors={colors}
      nowrap={nowrap}
      wordsOf={wordsOf}
    />
  );

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{
        title: isOverall
          ? t('sheets.setBudget')
          : t('sheets.setCategoryBudget', {name: displayCategoryName(scope.name, t)}),
        showCloseButton: true,
        onClosePress: () => {
          void SheetManager.hide(props.sheetId);
        },
      }}
      onOpen={handleOpen}
      onClose={handleClose}
      onBeforeClose={handleBeforeClose}
      onPositionChange={handlePosition}
      gestureEnabled>
      {/* F95c (I-014): with the number pad up the sheet is held to the room above it. The body scrolls
          and gives way; Save and Remove sit under it, so they stay above the pad. */}
      <ScrollView
        ref={bodyRef}
        onLayout={handleBodyLayout}
        testID="budget-body"
        style={bodyStyle}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={[gs.px20, gs.pt5]}>
          {scopes.length > 1 ? (
            <>
              <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb8}>
                {t('sheets.budgetScopeLabel')}
              </PrimaryText>
              {/* B6: a few scopes wrap, all in sight; a long list scrolls sideways in one row. */}
              {scopes.length < WRAP_BELOW ? (
                <View style={gs.mb4}>{chips(false)}</View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={gs.mb4}
                  testID="budget-scopes-scroll">
                  {chips(true)}
                </ScrollView>
              )}
            </>
          ) : null}

          {/* X9: the app's amount field (the user's currency, as the payload's; comma = decimal point;
            no "0" placeholder, X10), with an amount below the minimum as its own error. */}
          <View onLayout={handleFieldLayout} testID="budget-amount-place">
            <AmountInput
              value={amount}
              onChangeText={setAmount}
              label={isOverall ? t('sheets.monthlyBudgetLabel') : t('sheets.categoryBudgetLabel')}
              error={amountError}
              testID="budget-amount"
              autoFocus
            />
          </View>

          {/* The row is the switch (X8): one accessible node, one toggle path. Its subtitle says which
            months the budget covers (B2), so no second line repeats the switch. */}
          {/* A sheet's fields have no card: the switch row starts on their edge (RowInsetContext). */}
          <View style={gs.mt15}>
            <RowInsetContext.Provider value={false}>
              <ToggleRow
                title={t('sheets.everyMonth')}
                subtitle={
                  monthLabel
                    ? everyMonth
                      ? t('sheets.everyMonthFrom', {month: monthLabel})
                      : t('sheets.monthOnly', {month: monthLabel})
                    : t('sheets.everyMonthHint')
                }
                value={everyMonth}
                onValueChange={setEveryMonth}
              />
            </RowInsetContext.Provider>
          </View>
        </View>
      </ScrollView>

      <View style={[gs.px20, gs.pb10]}>
        <View style={gs.mt20}>
          <PrimaryButton onPress={handleSave} colors={colors} buttonTitle={t('common.save')} disabled={!isValid} />
        </View>

        {scope.currentAmount ? (
          <TouchableOpacity
            onPress={handleRemove}
            // 48 to touch: the sheet's last row, so a bottom slop would be clipped; the 15 gap is now inside the box.
            style={[gs.center, gs.minH48]}
            accessibilityRole="button"
            accessibilityLabel={t('sheets.removeBudget')}>
            <View style={gs.rowCenter}>
              <Icon name="trash-2" size={14} color={colors.danger} />
              <PrimaryText token="meta" color={colors.danger} style={gs.ml8}>
                {t('sheets.removeBudget')}
              </PrimaryText>
            </View>
          </TouchableOpacity>
        ) : null}
      </View>
    </CustomBottomSheet>
  );
});
