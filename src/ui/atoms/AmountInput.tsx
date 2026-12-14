import React, {forwardRef, useCallback, useId, useMemo, useRef, useState} from 'react';
import {
  InputAccessoryView,
  Keyboard,
  Platform,
  StyleProp,
  StyleSheet,
  TextInput,
  View,
  ViewStyle,
  type ReturnKeyTypeOptions,
} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from './PrimaryText';
import {AMOUNT_FONT_CAP} from './Amount';
import {FieldFrame, fieldA11y} from './FieldFrame';
import {useThemeColors} from '../hooks/useThemeColors';
import {useCurrency} from '../hooks/useCurrency';
import {useFormatAmount} from '../hooks/useFormatAmount';
import {usePreference} from '../hooks/usePreference';
import {formatNumber, isCurrencySymbolSuffix} from '../../platform/numberFormat';
import {typeStyle} from '../typeScale';
import {getCurrencyDecimals, getEffectiveLocaleForCurrency} from '../../platform/currencyLocale';
import {normalizeAmountExpression, type AmountOperator} from '../../domain/amountExpression';
import {useAmountCalculator} from '../hooks/useAmountCalculator';
import {
  amountEditProblem,
  excessDecimalsProblem,
  isOneEditFrom,
  markAsTyped,
  normalizeAmountInput,
  withoutGrouping,
  type AmountEditProblem,
} from '../../domain/amountInput';
import {AmountOperatorKeys} from './AmountOperatorKeys';
import {calculatorPreference} from '../../platform/calculatorPreference';
import {gs} from '../globalStyles';

interface AmountInputProps {
  value: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
  /** Outer container additions (e.g. the error-dependent bottom margin). */
  style?: StyleProp<ViewStyle>;
  returnKeyType?: ReturnKeyTypeOptions;
  onSubmitEditing?: () => void;
  accessibilityLabel?: string;
  /** Focus (and raise the keyboard) on mount. */
  autoFocus?: boolean;
  /** Select the whole amount on focus, so typing replaces a prefilled one (a refund's remainder, F3). */
  selectTextOnFocus?: boolean;
  /** Shown above the field (meta) and its spoken name unless `accessibilityLabel` is given. */
  label?: string;
  /** What is wrong with the amount (over the limit): the border turns, it shows below and is the hint (X9). */
  error?: string;
  /** One leading minus is kept, for a balance below zero (X11). The calculator is off in such a field. */
  allowNegative?: boolean;
  /** The field; its box is `${testID}-box`. */
  testID?: string;
}

/** U+2212, the minus every figure is shown with. A keystroke on the display maps it back to "-". */
const TRUE_MINUS = '\u2212';

/** A complete amount ("20000", "-12.50"): only these are grouped, so "" and "12." stay as typed. */
const COMPLETE_AMOUNT = /^-?\d+(\.\d+)?$/;

/**
 * The amount with its digits grouped, for a field that is not focused (X11).
 * Display only: the form keeps the raw text, since `normalizeAmountInput`
 * reads every comma as a decimal point. The typed decimals are kept ("12.50").
 * `locale` is the currency's (getEffectiveLocaleForCurrency), so the field groups
 * like the button and the lists: "1,25,000" for rupees in India (F96).
 */
const groupedForDisplay = (text: string, locale: string): string => {
  if (!COMPLETE_AMOUNT.test(text)) {
    return text;
  }
  const decimals = text.split('.')[1]?.length ?? 0;
  const grouped = formatNumber(Number(text), {
    locale,
    useGrouping: true,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  // F120b: Intl writes an ASCII hyphen; every other figure in zero shows a true minus.
  return grouped.replace(/^-/, TRUE_MINUS);
};

/** The grouping separator of `locale` ("," in en, "." in de, a narrow space in fr). */
const groupSeparator = (locale: string): string =>
  formatNumber(1111, {locale, useGrouping: true}).replace(/\p{Nd}/gu, '');

/**
 * Amount input with the currency symbol on the side the user's locale puts it
 * — "$ 1234" but "1234 kr". Previously ExpenseEntry and DebtEntry each
 * hardcoded the symbol as a prefix, disagreeing with the (already
 * locale-correct) formatted display strings for suffix currencies.
 *
 * With Settings → "Calculator in amount fields" on (2.8, off by default) the
 * field also takes + − × ÷: it shows the sum, a line under it shows the
 * result, and `value` / `onChangeText` carry only the RESULT, so every form
 * validates and saves an amount exactly as before. "=" or leaving the field
 * replaces the sum with its result.
 */
type TextInputHandle = React.ElementRef<typeof TextInput>;

const CALCULATOR_ERROR = {
  divideByZero: 'calculator.divideByZero',
  negative: 'calculator.negative',
  tooLarge: 'calculator.tooLarge',
  // The field's own decimals message already says this under it: no second line.
  decimals: null,
} as const;

const PROBLEM_TEXT = {
  groupMark: 'validation.amountGroupMark',
  markInWord: 'validation.amountMarkInWord',
  unreadable: 'validation.amountDigitsOnly',
} as const satisfies Record<AmountEditProblem, string>;

const OPERATOR_LABEL = {
  '+': 'calculator.plus',
  '−': 'calculator.minus',
  '×': 'calculator.times',
  '÷': 'calculator.divide',
  '=': 'calculator.equals',
} as const satisfies Record<AmountOperator | '=', string>;

/** How many times a mark occurs in a text. */
const countOf = (text: string, mark: string): number => text.split(mark).length - 1;

/** How long the text the last key left still stands for the native field's (E-02, final review M1). */
const KEYS_IN_FLIGHT_MS = 1000;

const AmountInputComponent = forwardRef<TextInputHandle, AmountInputProps>(
  (
    {
      value,
      onChangeText,
      onBlur,
      style,
      returnKeyType,
      onSubmitEditing,
      accessibilityLabel,
      autoFocus,
      selectTextOnFocus,
      label,
      error,
      allowNegative = false,
      testID,
    },
    ref,
  ) => {
    const colors = useThemeColors();
    const {t} = useTranslation();
    const formatAmount = useFormatAmount();
    const calculator = usePreference(calculatorPreference);
    const {symbol: currencySymbol, code: currencyCode} = useCurrency();
    const suffix = isCurrencySymbolSuffix(currencyCode);
    // The currency's own precision: a yen has no decimals, a dinar has three.
    // Extra digits are dropped as they are typed so what is shown is storable.
    const decimals = getCurrencyDecimals(currencyCode);

    // A minus is also an operator: a field that takes a sign below zero has no calculator.
    const sums = calculator && !allowNegative;
    const calc = useAmountCalculator({value, onChangeText, decimals, enabled: sums, allowNegative});
    const {settle} = calc;
    const handleBlur = useCallback(() => {
      settle();
      onBlur?.();
    }, [settle, onBlur]);

    const accessoryId = `amount-${useId()}`;
    const [focused, setFocused] = useState(false);
    // With selectTextOnFocus, the raw text replaces the grouped one on focus, so the native
    // select-all may have selected the old text: the raw amount is selected once, then let go.
    const [selectAll, setSelectAll] = useState(false);

    const locale = getEffectiveLocaleForCurrency(currencyCode);
    // The text as the person keyed it, while it differs from the amount only by the decimal mark
    // (E-02, W11 iOS addendum 3): the field never swaps a keyed "," for "." under their fingers,
    // because React Native on iOS then puts the caret back counted from the end of the old text and
    // the next digits land before the point ("134."). The form still gets the "." amount.
    const [keyedText, setKeyedText] = useState<{native: string; made: string} | null>(null);
    const typedText = keyedText !== null && keyedText.made === calc.text ? keyedText.native : calc.text;
    const shown = focused ? typedText : groupedForDisplay(calc.text, locale);
    // The last grouped display, while the field shows one. A keystroke can land before the
    // focus swap has rendered (X11): text that is that display plus one keystroke loses its
    // grouping first, so a grouping comma never becomes a decimal point.
    const groupedShown = useRef<string | null>(null);
    groupedShown.current = shown !== typedText ? shown : null;
    const {type} = calc;
    // Why the last edit was not taken as typed (E-01, E-02): said under the field until the next edit that is.
    const [problem, setProblem] = useState<AmountEditProblem | null>(null);
    const rawShown = useRef(typedText);
    rawShown.current = typedText;
    // The amount itself, for a native field that did take a "." the app once sent it.
    const rawValue = useRef(calc.text);
    rawValue.current = calc.text;
    // The text the native field sent with the last key, set at once: keys can come faster than the
    // field redraws, and the native text then still holds the "," the field made "." (E-02, W8 and
    // W11 Android). Kept only while the field shows what those keys made: a value from anywhere
    // else (the form, a settled sum) is what the native field holds now (final review M1).
    // Only while keys are in flight: the native field ignores the app's text only for a key that
    // came before that text landed, a matter of milliseconds. A paste is a person's later act.
    const lastKeyed = useRef<{text: string; at: number} | null>(null);
    const lastMade = useRef<string | null>(null);
    if (calc.text !== lastMade.current) {
      lastKeyed.current = null;
    }
    const handleChangeText = useCallback(
      (text: string) => {
        const grouped = groupedShown.current;
        groupedShown.current = null;
        setSelectAll(false);
        // The display's true minus is typed back as the "-" the form reads (F120b).
        const typed = text.replace(/^\u2212/, '-');
        const fromGrouped = grouped !== null && isOneEditFrom(text, grouped);
        // One keystroke on the grouped display is judged without the display's own separators.
        // A key on the "," the field kept as keyed: that comma is the decimal point the amount
        // already reads, so it is judged and read as the "." it stands for (E-02).
        const onKeptMark =
          !fromGrouped &&
          rawShown.current !== rawValue.current &&
          countOf(typed, ',') === 1 &&
          isOneEditFrom(typed, rawShown.current);
        const edit = fromGrouped
          ? withoutGrouping(typed, groupSeparator(locale))
          : onKeptMark
            ? typed.replace(',', '.')
            : typed;
        const options = {operators: sums, allowNegative};
        const now = Date.now();
        const keyedBefore =
          lastKeyed.current !== null && now - lastKeyed.current.at < KEYS_IN_FLIGHT_MS ? lastKeyed.current.text : null;
        lastKeyed.current = {text: typed, at: now};
        const againstKeyed = amountEditProblem(edit, fromGrouped ? edit : rawShown.current, options);
        const againstShown =
          againstKeyed !== null && !fromGrouped && rawValue.current !== rawShown.current
            ? amountEditProblem(edit, rawValue.current, options)
            : againstKeyed;
        // A key on what the native field itself held is a key, even when the shown text is two keys behind.
        const found =
          againstShown !== null && !fromGrouped && keyedBefore !== null
            ? amountEditProblem(edit, keyedBefore, options)
            : againstShown;
        setProblem(found);
        if (found === 'groupMark' || found === 'markInWord') {
          // The field is set back: a key after this one is judged against what it shows again.
          lastKeyed.current = null;
          // A thousands separator in a paste ("1,234" is 1.234 dinar), or a mark that belongs to a
          // word ("Rs.500"): no reading of it is safe, so the field keeps what it had. The form is told nothing; the field's text is set back.
          setRefused(count => count + 1);
          return;
        }
        // The "," the user keyed becomes "." below: which one it was decides what is said (W7).
        // Kept with the text this edit makes, so a value the form sets itself drops it (review L3).
        const made = sums ? normalizeAmountExpression(edit) : normalizeAmountInput(edit, {allowNegative});
        // Read now: the updater runs at the next render, when the shown text has already moved on.
        // With keys in flight the field has not redrawn since the key before: what that key made is
        // what it holds, so its keyed "," is kept (W11 iOS, the message named the decimals).
        const shownBefore = keyedBefore !== null ? lastMade.current : rawShown.current;
        lastMade.current = made;
        // Only a swapped decimal mark is kept as keyed: any other change the app makes is shown.
        setKeyedText(
          !fromGrouped && typed !== made && typed.replace(/,/g, '.') === made ? {native: typed, made} : null,
        );
        setTypedMark(before => ({
          mark: markAsTyped(edit, before?.text === shownBefore ? before.mark : null),
          text: made,
        }));
        type(edit);
      },
      [type, locale, sums, allowNegative],
    );
    // A refused edit changes no value, so nothing else would draw the field's own text again.
    const [, setRefused] = useState(0);
    // The decimal mark as the user keyed it ("," or "."), while the field holds one.
    const [typedMark, setTypedMark] = useState<{mark: string | null; text: string} | null>(null);

    // More decimals than the currency has: said while typing, not only once the field is left (W7).
    // A keyed "," that groups digits in this locale gets the thousands-separator message.
    // An Intl format: once per locale, not on every keystroke's render.
    const localeGroupSeparator = useMemo(() => groupSeparator(locale), [locale]);
    // Only while the field still shows what the user's own keys made: a sum settled or a value the
    // form set itself was not keyed, so its point is not a typed comma.
    const keyedMark = typedMark?.text === calc.text ? typedMark.mark : null;
    const excess = excessDecimalsProblem(calc.text, decimals, keyedMark, localeGroupSeparator);
    const excessText =
      excess === 'groupMark'
        ? t(PROBLEM_TEXT.groupMark)
        : excess === 'decimals'
          ? t('validation.amountDecimals', {count: decimals, code: currencyCode.toUpperCase()})
          : undefined;

    // The field's own refusal comes first: it is about the keystroke just made.
    const shownError = problem ? t(PROBLEM_TEXT[problem]) : (excessText ?? error);

    const symbol = (
      <PrimaryText token="body" variant="number" color={colors.secondaryText} maxFontSizeMultiplier={AMOUNT_FONT_CAP}>
        {currencySymbol}
      </PrimaryText>
    );

    const {result} = calc;
    const errorKey = result?.kind === 'error' ? CALCULATOR_ERROR[result.reason] : null;
    const resultLine =
      result?.kind === 'value'
        ? t('calculator.result', {amount: formatAmount(result.value)})
        : errorKey
          ? t(errorKey)
          : '';

    // iOS number pads have no return key: Done closes the keyboard (settling a sum first).
    const done = useCallback(() => {
      settle();
      Keyboard.dismiss();
    }, [settle]);
    const keys = (
      <AmountOperatorKeys
        colors={colors}
        onPress={calc.press}
        label={key => t(OPERATOR_LABEL[key])}
        operators={sums}
        onDone={Platform.OS === 'ios' ? done : undefined}
        doneLabel={t('common.done')}
      />
    );

    return (
      <View style={style}>
        <FieldFrame
          label={label}
          focused={focused}
          error={shownError}
          testID={testID}
          leading={suffix ? undefined : symbol}
          trailing={suffix ? symbol : undefined}>
          <TextInput
            ref={ref}
            style={[gs.flex1, gs.noFontPadding, styles.input, styles.text, {color: colors.primaryText}]}
            // Grouped digits while not focused, the raw ones while typing (X11).
            value={shown}
            onChangeText={handleChangeText}
            selection={selectAll ? {start: 0, end: calc.text.length} : undefined}
            // The user moved the cursor: the select-all lets go.
            onSelectionChange={
              selectAll
                ? ({nativeEvent: {selection}}) => {
                    if (selection.start !== 0 || selection.end !== calc.text.length) {
                      setSelectAll(false);
                    }
                  }
                : undefined
            }
            // The amount grows with the OS text size as every amount does, then stops: uncapped, the
            // field and its symbol pushed the Add form apart at the top three iPhone sizes (audit §9).
            maxFontSizeMultiplier={AMOUNT_FONT_CAP}
            // No placeholder: a "0" read as a value (X10). The symbol beside it is the hint.
            onFocus={() => {
              setFocused(true);
              setSelectAll(selectTextOnFocus === true);
            }}
            onBlur={() => {
              setFocused(false);
              setSelectAll(false);
              handleBlur();
            }}
            placeholderTextColor={colors.secondaryText}
            // K1: a field that takes a minus needs a keyboard with one. Android's decimal pad has none and
            // numbers-and-punctuation is iOS-only (Android falls back to letters): numeric is signed there.
            // C-23: on iPad (iPadOS 26 on) the number and decimal pads float as a popover over the form that
            // VoiceOver cannot leave; the docked keyboard on its numbers page is used there, refused as above.
            keyboardType={
              allowNegative || (Platform.OS === 'ios' && Platform.isPad)
                ? Platform.OS === 'ios'
                  ? 'numbers-and-punctuation'
                  : 'numeric'
                : decimals === 0
                  ? 'number-pad'
                  : 'decimal-pad'
            }
            returnKeyType={returnKeyType}
            onSubmitEditing={onSubmitEditing}
            {...fieldA11y({label: accessibilityLabel ?? label, error: shownError, hint: resultLine})}
            autoFocus={autoFocus}
            selectTextOnFocus={selectTextOnFocus}
            inputAccessoryViewID={Platform.OS === 'ios' ? accessoryId : undefined}
            // Landscape Android: no full-screen keyboard while the calculator keys are needed;
            // FormScroll keeps the field and its keys above the keyboard instead.
            disableFullscreenUI={sums}
          />
        </FieldFrame>
        {resultLine ? (
          <PrimaryText
            token="meta"
            variant="number"
            color={result?.kind === 'error' ? colors.error : colors.secondaryText}
            style={gs.mt5}
            accessibilityLiveRegion="polite">
            {resultLine}
          </PrimaryText>
        ) : null}
        {/* iOS: Done (and the operator keys) on the keyboard. Android: the operator keys under the field. */}
        {Platform.OS === 'ios' ? (
          // The keys live on the keyboard, but RN 0.88 (Fabric) also leaves the accessory's own
          // view in the layout, un-hidden by its first layout pass, screen-wide and painted with
          // `backgroundColor`: on a device it covered the field and swallowed its taps. A
          // zero-height clipping host keeps that view out of sight and out of hit-testing.
          <View style={styles.accessoryHost}>
            <InputAccessoryView nativeID={accessoryId} backgroundColor={colors.primaryBackground}>
              {keys}
            </InputAccessoryView>
          </View>
        ) : null}
        {sums && Platform.OS !== 'ios' && focused ? <View style={gs.mt5}>{keys}</View> : null}
      </View>
    );
  },
);

AmountInputComponent.displayName = 'AmountInput';

const styles = StyleSheet.create({
  accessoryHost: {height: 0, overflow: 'hidden'},
  // Fills the frame's box (48 with its border) rather than adding its own 48 inside it.
  input: {alignSelf: 'stretch'},
  text: typeStyle('body', 'medium'),
});

export const AmountInput = React.memo(AmountInputComponent);
