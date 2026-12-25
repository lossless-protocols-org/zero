import {useCallback, useMemo, useRef, useState} from 'react';
import {usePreventRemove} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';
import {dispatchNavigation, goBack} from '../../platform/navigationUtils';
import {appendErrorLog} from '../../platform/errorLog';
import {DISMISS_DELAY_MS, useDialog} from '../context/DialogContext';

/**
 * True only while leaveSaved's own goBack runs. The leave is dispatched and
 * held (or not) synchronously inside that call, so the flag can never reach a
 * later Back on this or another form.
 */
let leavingSaved = false;

/** The screens' "Discard changes?" question, asked the same way by forms and sheets. */
const useDiscardDialog = () => {
  const {t} = useTranslation();
  return useMemo(
    () => ({
      // Safe: `as const` only narrows the literals to the dialog type and tone showDialog takes.
      type: 'warning' as const,
      tone: 'danger' as const,
      message: t('dialog.discardChanges'),
      okLabel: t('dialog.discard'),
      cancelLabel: t('dialog.keepEditing'),
    }),
    [t],
  );
};

/**
 * Leaves a form after its save or delete went through: no "Discard changes?".
 * Call it only after the write succeeded, so a failed save stays guarded.
 */
export const leaveSaved = (): boolean => {
  leavingSaved = true;
  try {
    return goBack();
  } finally {
    leavingSaved = false;
  }
};

/**
 * F143, owner ruling A4: every form asks "Discard changes?" before a leave
 * drops what was typed, and only when something changed: `values` (the
 * fields a person edits, JSON-plain) differ from their values at open. An
 * untouched form, or one edited back to how it opened, leaves at once.
 *
 * `ready` is false while the form still loads its record or defaults; the
 * opening values are taken on the first render it is true.
 *
 * `carriedOpening` (the add form's Spent / Money in switch, owner walk
 * 2026-12-12): values the form was handed by the other side, given as they
 * were when the screen opened. They replace the form's own opening values,
 * so carrying a typed amount across stays a change, and a switch with
 * nothing typed is none. `values` must then be an object with those keys.
 *
 * Built on usePreventRemove, so the header back, Android's back and the iOS
 * swipe-back (native-stack turns the gesture off while a leave is held) are
 * all asked the same way.
 */
export const useDiscardGuard = <V extends object>(values: V, ready = true, carriedOpening?: Partial<V>): void => {
  const discardDialog = useDiscardDialog();
  const {showDialog} = useDialog();
  const current = JSON.stringify(values);
  // Object.assign keeps the keys in `values`' order, so the two strings compare field by field.
  const openingOf = () => (carriedOpening ? JSON.stringify(Object.assign({}, values, carriedOpening)) : current);
  const [opening, setOpening] = useState<string | null>(ready ? openingOf : null);
  if (ready && opening === null) {
    setOpening(openingOf());
  }
  const changed = opening !== null && current !== opening;
  const asking = useRef(false);

  usePreventRemove(changed, ({data}) => {
    if (leavingSaved) {
      dispatchNavigation(data.action);
      return;
    }
    if (asking.current) {
      return;
    }
    asking.current = true;
    showDialog(discardDialog)
      .then(discard => {
        if (discard) {
          dispatchNavigation(data.action);
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false))
      .finally(() => {
        asking.current = false;
      });
  });
};

/**
 * N-64 (Wave 12): the same question for a sheet, which a navigation guard cannot hold. The
 * sheet calls it when a leave would drop unsaved changes, and acts on the answer: true is
 * Discard, false is Keep editing, null is "already asking" (a second tap while the dialog is up).
 *
 * It resolves only once the dialog's Modal has faded, so the caller may then dismiss its own
 * window or show a sheet again: on iOS a view presented or dismissed while a Modal is still
 * going away is dropped and the app froze (I-038 class). For the same reason a sheet built on
 * react-native-actions-sheet asks only after its own Modal is gone (its onClose), never while
 * it is animating closed.
 */
export const useAskDiscard = (): (() => Promise<boolean | null>) => {
  const discardDialog = useDiscardDialog();
  const {showDialog} = useDialog();
  const asking = useRef(false);
  return useCallback(async () => {
    if (asking.current) {
      return null;
    }
    asking.current = true;
    try {
      const discard = await showDialog(discardDialog);
      await new Promise<void>(resolve => setTimeout(resolve, DISMISS_DELAY_MS));
      return discard;
    } finally {
      asking.current = false;
    }
  }, [showDialog, discardDialog]);
};
