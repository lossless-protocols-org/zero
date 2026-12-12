import React, {forwardRef, useCallback, useId, useRef, useState} from 'react';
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
import type {AmountOperator} from '../../domain/amountExpression';
import {useAmountCalculator} from '../hooks/useAmountCalculator';
import {isOneEditFrom, withoutGrouping} from '../../domain/amountInput';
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
} as const;

const OPERATOR_LABEL = {
  '+': 'calculator.plus',
  '−': 'calculator.minus',
  '×': 'calculator.times',
  '÷': 'calculator.divide',
  '=': 'calculator.equals',
} as const satisfies Record<AmountOperator | '=', string>;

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
    const shown = focused ? calc.text : groupedForDisplay(calc.text, locale);
    // The last grouped display, while the field shows one. A keystroke can land before the
    // focus swap has rendered (X11): text that is that display plus one keystroke loses its
    // grouping first, so a grouping comma never becomes a decimal point.
    const groupedShown = useRef<string | null>(null);
    groupedShown.current = shown !== calc.text ? shown : null;
    const {type} = calc;
    const handleChangeText = useCallback(
      (text: string) => {
        const grouped = groupedShown.current;
        groupedShown.current = null;
        setSelectAll(false);
        // The display's true minus is typed back as the "-" the form reads (F120b).
        const typed = text.replace(/^\u2212/, '-');
        type(grouped !== null && isOneEditFrom(text, grouped) ? withoutGrouping(typed, groupSeparator(locale)) : typed);
      },
      [type, locale],
    );

    const symbol = (
      <PrimaryText token="body" variant="number" color={colors.secondaryText} maxFontSizeMultiplier={AMOUNT_FONT_CAP}>
        {currencySymbol}
      </PrimaryText>
    );

    const {result} = calc;
    const resultLine =
      result?.kind === 'value'
        ? t('calculator.result', {amount: formatAmount(result.value)})
        : result?.kind === 'error'
          ? t(CALCULATOR_ERROR[result.reason])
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
          error={error}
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
            keyboardType={
              allowNegative
                ? Platform.OS === 'ios'
                  ? 'numbers-and-punctuation'
                  : 'numeric'
                : decimals === 0
                  ? 'number-pad'
                  : 'decimal-pad'
            }
            returnKeyType={returnKeyType}
            onSubmitEditing={onSubmitEditing}
            {...fieldA11y({label: accessibilityLabel ?? label, error, hint: resultLine})}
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
