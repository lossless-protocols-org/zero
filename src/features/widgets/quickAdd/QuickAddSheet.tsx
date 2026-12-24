import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Animated, BackHandler, Platform, Pressable, ScrollView, StyleSheet, TextInput, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {AmountInput} from '../../../ui/atoms/AmountInput';
import {CustomInput} from '../../../ui/atoms/CustomInput';
import {expenseDescriptionSchema} from '../../../i18n/validationSchema';
import {Icon} from '../../../ui/atoms/Icons';
import {CategoryContainer} from '../../../ui/molecules/CategoryContainer';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useAskDiscard} from '../../../ui/hooks/useDiscardGuard';
import {DialogProvider} from '../../../ui/context/DialogContext';
import {DialogView} from '../../../ui/molecules/DialogView';
import {gs, hitSlop} from '../../../ui/globalStyles';
import {logRejection} from '../../../platform/errorLog';
import {useQuickAdd, type QuickAddKind, type QuickAddPrefill} from './useQuickAdd';
import {useSheetMotion} from './useSheetMotion';
import type {QuickAddHost} from './host';

interface QuickAddSheetProps {
  kind: QuickAddKind;
  categoryId: string;
  /** False before onboarding: nothing can be saved yet. */
  ready: boolean;
  /** Where the sheet is shown, and so how it leaves. */
  host: QuickAddHost;
  /** Opens filled in ("add again"). */
  prefill?: QuickAddPrefill;
}

type TextInputHandle = React.ElementRef<typeof TextInput>;

/** Space between the card's last row and the keyboard or the screen's edge (dp). */
const CARD_GAP = 16;

/**
 * The quick-add sheet (2.8): a card at the bottom of a see-through window over
 * the home screen (Android) or over the app (QuickAddHost). Amount first (keyboard
 * up at once), then the category, an optional title, Save. Tapping outside,
 * Close or Back leave without saving; with something typed they first ask
 * "Discard changes?", as a screen does (N-64). Motion: useSheetMotion.
 *
 * The sheet has its own dialog host: Android's window (QuickAddRoot) has none,
 * and in the app (iOS) the sheet is a modal screen, so a dialog drawn inside it
 * is presented over it, while the card stays still.
 */
export const QuickAddSheet: React.FC<QuickAddSheetProps> = props => (
  <DialogProvider DialogView={DialogView}>
    <QuickAddCard {...props} />
  </DialogProvider>
);

const QuickAddCard: React.FC<QuickAddSheetProps> = ({kind, categoryId, ready, host, prefill}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const amountRef = useRef<TextInputHandle>(null);
  const textRef = useRef<TextInputHandle>(null);
  // Laid out for no keyboard (clear of the gesture bar); useSheetMotion lifts
  // the card over the keyboard, minus the room the keyboard covers anyway.
  const bottomPadding = Math.max(insets.bottom, CARD_GAP) + 4;
  const {cardMotion, scrimMotion, leave, onRootLayout} = useSheetMotion(bottomPadding - CARD_GAP, host);
  // N-64: `changed` is true while the form holds something typed that a leave would drop;
  // `saving` while a save is in flight (QuickAddForm keeps both). `leaving` once the sheet is on
  // its way out (Save, More details, Open zero, a leave asked for): no question is asked then, so
  // no dialog ever comes up over a sheet that is going away (I-038 class).
  const changed = useRef(false);
  const saving = useRef(false);
  const leaving = useRef(false);
  const leaveOnce = useCallback(
    (then?: () => void) => {
      leaving.current = true;
      leave(then);
    },
    [leave],
  );
  const askDiscard = useAskDiscard();
  // A tap outside, Close and Back. Discard leaves once the dialog has faded, so the window or
  // screen is not dismissed under it.
  const close = useCallback(() => {
    if (leaving.current || saving.current) {
      return;
    }
    if (!changed.current) {
      leaveOnce();
      return;
    }
    logRejection(
      askDiscard().then(discard => {
        if (discard === true) {
          leaveOnce();
        }
      }),
    );
  }, [leaveOnce, askDiscard]);
  // B153: Money in's "More details" opens the full form empty (only a spent entry's fields are
  // carried), so what was typed is asked about first, as a close would. The sheet is still then.
  const askToDrop = useCallback(
    (go: () => void) => {
      if (leaving.current || saving.current) {
        return;
      }
      logRejection(
        askDiscard().then(discard => {
          if (discard === true) {
            go();
          }
        }),
      );
    },
    [askDiscard],
  );
  // Added after useSheetMotion's own Back listener, so it runs first (React Native calls the
  // last added first). Untouched, it lets that one leave; otherwise it asks, or does nothing
  // while a save is in flight or the sheet is already leaving.
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!changed.current && !saving.current) {
        return false;
      }
      close();
      return true;
    });
    return () => back.remove();
  }, [close]);
  const placement = {paddingBottom: bottomPadding};

  return (
    <View style={[gs.flex1, styles.bottom]} onLayout={onRootLayout}>
      {host.drawsScrim ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.scrim, scrimMotion]} />
      ) : null}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel={t('quickAdd.close')}
      />
      <Animated.View style={[styles.card, cardMotion, placement, {backgroundColor: colors.primaryBackground}]}>
        <View style={[gs.row, gs.itemsCenter, gs.mb15]}>
          <PrimaryText token="barTitle" weight="semibold" style={gs.flex1} accessibilityRole="header">
            {kind === 'income' ? t('quickAdd.incomeTitle') : t('quickAdd.expenseTitle')}
          </PrimaryText>
          <Pressable
            onPress={close}
            hitSlop={hitSlop}
            accessibilityRole="button"
            accessibilityLabel={t('quickAdd.close')}
            style={[gs.size40, gs.center]}>
            <Icon name="x" size={22} color={colors.secondaryText} />
          </Pressable>
        </View>
        {ready ? (
          <QuickAddForm
            kind={kind}
            categoryId={categoryId}
            amountRef={amountRef}
            textRef={textRef}
            leave={leaveOnce}
            openFull={host.openFull}
            prefill={prefill}
            changed={changed}
            saving={saving}
            askToDrop={askToDrop}
          />
        ) : (
          <View>
            <PrimaryText color={colors.secondaryText} style={gs.mb20}>
              {t('quickAdd.notReady')}
            </PrimaryText>
            <PrimaryButton
              colors={colors}
              buttonTitle={t('quickAdd.openZero')}
              onPress={() => leaveOnce(() => host.openFull('expense'))}
            />
          </View>
        )}
      </Animated.View>
    </View>
  );
};

interface QuickAddFormProps {
  kind: QuickAddKind;
  categoryId: string;
  amountRef: React.RefObject<TextInputHandle | null>;
  textRef: React.RefObject<TextInputHandle | null>;
  leave: (then?: () => void) => void;
  openFull: QuickAddHost['openFull'];
  prefill?: QuickAddPrefill;
  /** Set to whether the amount or the title differ from how the sheet opened. */
  changed: React.RefObject<boolean>;
  /** Set to whether a save is in flight. */
  saving: React.RefObject<boolean>;
  /** Asks "Discard changes?" and runs the step on Discard (Money in's "More details", B153). */
  askToDrop: (go: () => void) => void;
}

const QuickAddForm: React.FC<QuickAddFormProps> = ({
  kind,
  categoryId,
  amountRef,
  textRef,
  leave,
  openFull,
  prefill,
  changed,
  saving,
  askToDrop,
}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const form = useQuickAdd(kind, categoryId, leave, openFull, prefill);
  // What was typed, against how the sheet opened (an "add again" opens filled in). The category is
  // left out: it is chosen for the person at open and again when the list loads, and alone it saves nothing.
  const typed = JSON.stringify([form.amount, form.text]);
  const [opening] = useState(typed);
  const isChanged = typed !== opening;
  useEffect(() => {
    changed.current = isChanged;
    saving.current = form.saving;
  }, [changed, isChanged, saving, form.saving]);

  const selected = form.categories?.filter(c => c.id === form.categoryId) ?? [];

  return (
    <View>
      <AmountInput
        ref={amountRef}
        // The keyboard comes up with the sheet: the amount is what the user came to type.
        autoFocus
        value={form.amount}
        onChangeText={form.setAmount}
        accessibilityLabel={t('quickAdd.amount')}
        error={form.amountError}
        // iOS 26+ floats a return key over the number pad's top edge, on top of Save; there the
        // next field is a tap away, so the amount field has none.
        returnKeyType={Platform.OS === 'android' ? 'next' : undefined}
        onSubmitEditing={() => textRef.current?.focus()}
        style={gs.mb15}
      />
      {kind === 'expense' ? (
        // The row's height is kept from the first frame, so the card does not
        // grow when the categories arrive a moment after it appears.
        <View style={styles.chips}>
          {form.categories && form.categories.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <CategoryContainer
                categories={form.categories}
                selectedCategories={selected}
                toggleCategorySelection={c => form.setCategoryId(c.id ?? '')}
                colors={colors}
                nowrap
              />
            </ScrollView>
          ) : null}
        </View>
      ) : null}
      {/* X9: the app's field (its accessible name is the placeholder, as before). */}
      <CustomInput
        ref={textRef}
        colors={colors}
        input={form.text}
        setInput={form.setText}
        placeholder={kind === 'income' ? t('quickAdd.note') : t('quickAdd.whatFor')}
        returnKeyType="done"
        onSubmitEditing={() => logRejection(form.save())}
        maxLength={kind === 'income' ? undefined : 25}
        // A note over 50 says so, under the field ("Note can be up to 50 characters."), not only a dead Save.
        schema={expenseDescriptionSchema}
      />
      <View style={[gs.row, gs.gap10, gs.mt15]}>
        <View style={gs.flex1}>
          <PrimaryButton
            colors={colors}
            variant="outline"
            buttonTitle={t('quickAdd.moreDetails')}
            onPress={kind === 'income' && isChanged ? () => askToDrop(form.moreDetails) : form.moreDetails}
            fullWidth
          />
        </View>
        <View style={gs.flex1}>
          <PrimaryButton
            colors={colors}
            buttonTitle={t('quickAdd.save')}
            onPress={() => logRejection(form.save())}
            disabled={!form.isValid}
            loading={form.saving}
            fullWidth
          />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  bottom: {justifyContent: 'flex-end'},
  // Material's scrim, drawn by the sheet only where no window dims behind it.
  scrim: {backgroundColor: 'rgba(0,0,0,0.32)'},
  // One chip (48 dp touch target) and its bottom margin, reserved before the chips load.
  chips: {minHeight: 56, marginBottom: 10},
  card: {borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 16},
});
