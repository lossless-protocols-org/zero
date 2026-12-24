import {StyleSheet, TextInput, View, KeyboardTypeOptions, type ReturnKeyTypeOptions} from 'react-native';
import React, {useState, useCallback, useId, memo, forwardRef} from 'react';
import {useTranslation} from 'react-i18next';
import {Icon} from './Icons';
import {IconButton} from './IconButton';
import {FieldFrame, fieldA11y} from './FieldFrame';
import type {ThemeColors} from '../hooks/useThemeColors';
import {useLargeText} from '../hooks/useLargeText';
import {gs, SPACE} from '../globalStyles';
import {typeStyle} from '../typeScale';
import type {FieldRules} from '../../i18n/validationSchema';
import type {IconName} from './IconRegistry';

interface CustomInputProps {
  input: string;
  setInput: (value: string) => void;
  colors: ThemeColors;
  /** Optional: a labelled field needs none (BK7). The name when there is no label. */
  placeholder?: string;
  label?: string;
  schema?: FieldRules<string>;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoFocus?: boolean;
  secureTextEntry?: boolean;
  multiline?: boolean;
  maxLength?: number;
  onBlur?: () => void;
  onFocus?: () => void;
  /** An icon at the start of the field (the currency searches). */
  leading?: IconName;
  disabled?: boolean;
  /**
   * Keyboard flow between fields: 'next' keeps the keyboard up and
   * `onSubmitEditing` moves focus on; 'done' (default) closes it.
   */
  returnKeyType?: ReturnKeyTypeOptions;
  onSubmitEditing?: () => void;
  /** Extra error lines from the caller (e.g. "already exists"). */
  externalError?: string;
  /** The field; its box is `${testID}-box`. */
  testID?: string;
}

type TextInputHandle = React.ElementRef<typeof TextInput>;

const CustomInputComponent = forwardRef<TextInputHandle, CustomInputProps>(
  (
    {
      colors,
      input,
      setInput,
      placeholder,
      label,
      schema,
      keyboardType,
      autoCapitalize,
      autoFocus = false,
      secureTextEntry = false,
      multiline = false,
      maxLength,
      onBlur,
      onFocus,
      leading,
      disabled = false,
      returnKeyType,
      onSubmitEditing,
      externalError,
      testID,
    },
    ref,
  ) => {
    const {t} = useTranslation();
    const [hasInteracted, setHasInteracted] = useState(false);
    const [isFocused, setIsFocused] = useState(false);
    // BK7: a hidden entry can be shown, to check a passphrase before it is kept.
    const [revealed, setRevealed] = useState(false);
    // A-401: a single-line input cannot wrap its hint, so at large text a long
    // one was cut ("Savings plan, card bi…"). There the field wraps and its box
    // grows (FieldFrame's minHeight); return still saves or moves on, never a
    // new line. A hidden entry stays one line (the platforms do not mix the two).
    const largeText = useLargeText();
    const wraps = multiline || (largeText && !secureTextEntry);

    // A message that names the field uses the label the user sees (C24).
    const schemaErrors = hasInteracted ? (schema?.issues(input, label) ?? []) : [];
    // Only a shown label can name the input; without one the placeholder does, as before.
    const labelNodeId = `field-label-${useId()}`;
    const labelId = label ? labelNodeId : undefined;
    const messages = [...schemaErrors.map(issue => issue.message), ...(externalError ? [externalError] : [])];
    // Every message, one per line, in the frame's error line.
    const error = messages.length > 0 ? messages.join('\n') : undefined;

    const handleFocus = useCallback(() => {
      setIsFocused(true);
      onFocus?.();
    }, [onFocus]);

    const handleBlur = useCallback(() => {
      setIsFocused(false);
      setHasInteracted(true);
      onBlur?.();
    }, [onBlur]);

    const handleChangeText = useCallback(
      (text: string) => {
        // A field that wraps only for the text size still holds one line: a pasted break becomes a space.
        setInput(multiline ? text : text.replace(/[\r\n]+/g, ' '));
        if (!hasInteracted) {
          setHasInteracted(true);
        }
      },
      [setInput, hasInteracted, multiline],
    );

    return (
      <FieldFrame
        label={label}
        labelId={labelId}
        error={error}
        focused={isFocused}
        disabled={disabled}
        testID={testID}
        style={styles.field}
        leading={leading ? <Icon name={leading} size={20} color={colors.secondaryText} /> : undefined}
        trailing={
          secureTextEntry ? (
            // The 48 target sits over the 1.5 border, so the field stays 48 tall.
            <View style={styles.eye}>
              <IconButton
                icon={revealed ? 'eye-off' : 'eye'}
                color={colors.secondaryText}
                accessibilityLabel={revealed ? t('common.hidePassphrase') : t('common.showPassphrase')}
                onPress={() => setRevealed(shown => !shown)}
                disabled={disabled}
              />
            </View>
          ) : undefined
        }>
        <TextInput
          // S-003: iOS swaps the native view when a mounted field turns multiline, and React Native
          // gives the new one its accessibility label and return key only when those props change:
          // a text size raised with the form open left the field with no name. Mounted anew, it has all.
          key={wraps ? 'wraps' : 'line'}
          ref={ref}
          style={[
            gs.flex1,
            gs.noFontPadding,
            styles.input,
            styles.text,
            wraps && !multiline ? styles.centred : undefined,
            {color: colors.primaryText},
          ]}
          value={input}
          onChangeText={handleChangeText}
          onFocus={handleFocus}
          onBlur={handleBlur}
          placeholder={placeholder}
          placeholderTextColor={colors.secondaryText}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoFocus={autoFocus}
          secureTextEntry={secureTextEntry && !revealed}
          multiline={wraps}
          maxLength={maxLength}
          editable={!disabled}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          // Return never adds a line to a one-line field, even one that wraps; 'next'
          // keeps the keyboard up while focus hops to the next field.
          submitBehavior={multiline ? undefined : returnKeyType === 'next' ? 'submit' : 'blurAndSubmit'}
          {...fieldA11y({label: label ?? placeholder, error, labelId})}
        />
      </FieldFrame>
    );
  },
);

CustomInputComponent.displayName = 'CustomInput';

export const CustomInput = memo(CustomInputComponent);

const styles = StyleSheet.create({
  // The space under a field, as before the frame (5, now on the 4 grid).
  field: {marginBottom: SPACE.xs},
  // Fills the frame's box (48 with its border) rather than adding its own 48 inside it.
  input: {alignSelf: 'stretch'},
  eye: {marginVertical: -1.5},
  // A wrapped one-line field keeps its text in the middle of the box, as a single line sits (Android).
  centred: {textAlignVertical: 'center'},
  text: typeStyle('body', 'medium'),
});
