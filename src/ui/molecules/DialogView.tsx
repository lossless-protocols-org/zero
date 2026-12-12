import React from 'react';
import {Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {PrimaryButton} from '../atoms/PrimaryButton';
import {Icon} from '../atoms/Icons';
import {useThemeColors} from '../hooks/useThemeColors';
import type {DialogType, DialogViewProps} from '../context/DialogContext';
import {gs} from '../globalStyles';
import type {IconName} from '../atoms/IconRegistry';

const TYPE_ICON: Record<DialogType, IconName> = {
  success: 'badge-check',
  warning: 'shield-alert',
  error: 'alert-circle',
  info: 'badge-info',
};

const TYPE_LABEL = {
  success: 'dialog.typeSuccess',
  warning: 'dialog.typeWarning',
  error: 'dialog.typeError',
  info: 'dialog.typeInfo',
} as const satisfies Record<DialogType, string>;

/** Above this OS font scale, or with a label longer than this, the two buttons stack (X1). */
const STACK_FONT_SCALE = 1.3;
const STACK_LABEL_LENGTH = 14;

/**
 * The app's alert/confirm dialog, driven by DialogProvider (X1, design audit
 * 2026-12): one card with no coloured bar, the message left-aligned, a
 * neutral Cancel and an ink confirm — or a `danger` confirm that names its
 * verb when the dialog removes data. Only warnings, errors and danger
 * dialogs carry an icon; every dialog keeps its spoken type prefix.
 */
export const DialogView: React.FC<DialogViewProps> = ({visible, dialog: display, onClose}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const {fontScale, height} = useWindowDimensions();

  // Backdrop tap, Android back and the escape gesture are a dismiss, never a
  // choice: showDialog reads it as Cancel, showChoice as 'dismissed'.
  const dismiss = () => onClose('dismissed');

  const dialogType = display?.type ?? 'info';
  const danger = display?.tone === 'danger';
  const iconColor = danger || dialogType === 'error' ? colors.danger : colors.attention;
  const showIcon = danger || dialogType === 'warning' || dialogType === 'error';
  const showCancel = display?.showCancel ?? false;
  const okLabel = display?.okLabel ?? t('common.ok'); // C35: a lone info-alert button is OK too (F154)
  const cancelLabel = display?.cancelLabel ?? t('common.cancel');
  const options = display?.options;
  // Options plus Cancel never fit side by side in the card: they always stack (F11).
  const stacked =
    options !== undefined ||
    (showCancel &&
      (fontScale > STACK_FONT_SCALE || okLabel.length > STACK_LABEL_LENGTH || cancelLabel.length > STACK_LABEL_LENGTH));

  // Screen readers: say what kind of dialog this is, then the message (M28).
  // Opening the modal moves focus to the message, which reads it once; an
  // announcement or a live region as well made TalkBack say it twice.
  const spokenMessage = t('dialog.spoken', {type: t(TYPE_LABEL[dialogType]), message: display?.message ?? ''});

  // F11: each option is a neutral outlined peer; Cancel stays the quiet controlFill button below them.
  const confirm = options ? (
    options.map((label, option) => (
      <PrimaryButton
        key={label}
        colors={colors}
        size="md"
        variant="outline"
        buttonTitle={label}
        onPress={() => onClose({option})}
      />
    ))
  ) : (
    <View style={stacked ? undefined : gs.flex1}>
      <PrimaryButton
        colors={colors}
        size="md"
        // A two-choice dialog pushes neither choice: both buttons are neutral peers.
        variant={danger ? 'danger' : display?.choice ? 'secondary' : 'primary'}
        buttonTitle={okLabel}
        onPress={() => onClose('ok')}
      />
    </View>
  );
  const cancel = showCancel ? (
    <View style={stacked ? undefined : gs.flex1}>
      <PrimaryButton
        colors={colors}
        size="md"
        variant="secondary"
        buttonTitle={cancelLabel}
        onPress={() => onClose('cancel')}
      />
    </View>
  ) : null;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      // Android hardware back previously did nothing while a dialog was up
      // (and RN warns without this). It dismisses.
      onRequestClose={dismiss}>
      {/* The scrim and the card wrapper only route taps: hidden from assistive
          tech, so it reaches the message and the buttons inside (M28). The
          backdrop tap stays; a screen reader dismisses with Escape / Back. */}
      <Pressable
        style={[gs.flex1, gs.center, {backgroundColor: colors.scrim}]}
        accessible={false}
        importantForAccessibility="no"
        onPress={dismiss}>
        <Pressable
          style={[gs.wFull, gs.itemsCenter]}
          accessible={false}
          importantForAccessibility="no"
          accessibilityViewIsModal
          onAccessibilityEscape={dismiss}
          onPress={event => event.stopPropagation()}>
          {/* I-401 (BAK-019): at the largest text a confirm ran off both ends of the screen and Cancel
              could not be reached. The card stays inside the window; all of it scrolls, buttons too. */}
          <View
            testID="dialog-card"
            style={[
              gs.rounded16,
              styles.card,
              {maxHeight: height * CARD_MAX_SHARE, backgroundColor: colors.secondaryAccent},
            ]}>
            <ScrollView
              testID="dialog-scroll"
              style={styles.scroll}
              contentContainerStyle={gs.p20}
              alwaysBounceVertical={false}
              keyboardShouldPersistTaps="handled">
              {showIcon ? (
                <View style={gs.mb10}>
                  <Icon name={danger ? TYPE_ICON.warning : TYPE_ICON[dialogType]} size={24} color={iconColor} />
                </View>
              ) : null}
              <PrimaryText
                token="body"
                color={colors.primaryText}
                style={[gs.textLeft, styles.body]}
                accessibilityRole="alert"
                accessibilityLabel={spokenMessage}>
                {display?.message}
              </PrimaryText>
              {display?.bullets?.length ? (
                <View style={[gs.wFull, gs.mt15, gs.gap12]}>
                  {display.bullets.map(bullet => (
                    <View key={bullet.text} style={[gs.row, gs.itemsStart, gs.gap10]}>
                      <View style={[gs.size24, gs.rounded8, gs.center, {backgroundColor: colors.containerColor}]}>
                        <Icon name={bullet.icon} size={13} color={colors.primaryText} />
                      </View>
                      <PrimaryText token="meta" color={colors.secondaryText} style={[gs.flex1, gs.textLeft]}>
                        {bullet.text}
                      </PrimaryText>
                    </View>
                  ))}
                </View>
              ) : null}
              <View style={[gs.mt20, gs.gap12, stacked ? undefined : gs.row]}>
                {stacked ? (
                  <>
                    {confirm}
                    {cancel}
                  </>
                ) : (
                  <>
                    {cancel}
                    {confirm}
                  </>
                )}
              </View>
            </ScrollView>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

/** The most of the window's height the card takes; past it, the card scrolls (I-401). */
const CARD_MAX_SHARE = 0.9;

const styles = StyleSheet.create({
  card: {width: '80%', maxWidth: 360, overflow: 'hidden'},
  scroll: {flexGrow: 0},
  body: {lineHeight: 20},
});
