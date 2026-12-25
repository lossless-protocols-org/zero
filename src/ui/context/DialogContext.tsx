import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
  useMemo,
  type ReactNode,
} from 'react';
import type {IconName} from '../atoms/IconRegistry';
import {markSheetShown} from '../hooks/useSheetShown';

export type DialogType = 'success' | 'warning' | 'error' | 'info';

/**
 * One line of a structured list inside a dialog.
 *
 * Long explanatory dialogs used to pass their bullets inside `message` as
 * "\n• ..." text. That renders centred (the message is centre-aligned under
 * the icon), so every line wrapped to a different width with no left edge to
 * read down and no space between points — unreadable for anything longer than
 * a sentence. Bullets are structured instead: left-aligned, evenly spaced, and
 * each with an icon that carries meaning on its own.
 */
interface DialogBullet {
  /** Icon registry name, e.g. 'share-2'. */
  icon: IconName;
  text: string;
}

/** `danger` only for a confirm whose verb removes data: its button fills `danger` (X1). */
type DialogTone = 'neutral' | 'danger';

interface BaseConfig {
  /** Keeps the icon (warning, error) and the spoken prefix; no longer colours the dialog. */
  type?: DialogType;
  message: string;
  bullets?: DialogBullet[];
  cancelLabel?: string;
}

/** A confirm. A danger confirm must name its verb ("Delete everything"), never a bare "OK". */
type DialogConfig =
  (BaseConfig & {tone?: 'neutral'; okLabel?: string}) | (BaseConfig & {tone: 'danger'; okLabel: string});

/** What a two-choice dialog resolved: a button, or a dismiss (backdrop, Android back, screen-reader escape). */
type ChoiceResult = 'ok' | 'cancel' | 'dismissed';

/** Two real choices, both named; a dismiss picks neither. */
interface ChoiceConfig extends BaseConfig {
  okLabel: string;
  cancelLabel: string;
}

/** One named answer of an options choice (F11). */
interface ChoiceOption<K extends string> {
  key: K;
  label: string;
}

/**
 * A choice between named options, plus Cancel (F11, B4): an option resolves
 * its key; Cancel and any dismiss resolve null, which means "do nothing".
 * `cancelLabel` defaults to Cancel.
 */
interface OptionsConfig<K extends string> extends BaseConfig {
  options: readonly ChoiceOption<K>[];
}

/** What a dialog closed with: a button or a dismiss, or the index of the option tapped. */
type CloseResult = ChoiceResult | {option: number};

type AlertConfig = Omit<BaseConfig, 'cancelLabel'> & {okLabel?: string};

/** Two named choices (`okLabel`/`cancelLabel`), or options plus Cancel (F11). */
interface ShowChoice {
  (config: ChoiceConfig): Promise<ChoiceResult>;
  <K extends string>(config: OptionsConfig<K>): Promise<K | null>;
}

interface DialogContextType {
  /** A confirm: true for OK; Cancel and any dismiss are false. */
  showDialog: (config: DialogConfig) => Promise<boolean>;
  /**
   * Two choices where a dismiss must not count as either: it resolves 'dismissed'.
   * With `options`, each option resolves its key and Cancel or a dismiss resolves null.
   */
  showChoice: ShowChoice;
  showAlert: (config: AlertConfig) => Promise<void>;
}

const DialogContext = createContext<DialogContextType | undefined>(undefined);

/** What the view draws for one dialog. */
interface DialogDisplay extends BaseConfig {
  okLabel?: string;
  tone?: DialogTone;
  /** Two real choices (showChoice): both buttons are neutral peers. */
  choice?: boolean;
  /** Options plus Cancel (F11): stacked, the options first. */
  options?: readonly string[];
  showCancel: boolean;
}

interface InternalDialog extends DialogDisplay {
  resolve: (result: CloseResult) => void;
  reject: (reason: Error) => void;
}

/**
 * Fade-out time of the Modal before the next queued dialog is presented. Also what a caller waits
 * before presenting or dismissing a view of its own after a dialog closed (useAskDiscard, N-64).
 */
export const DISMISS_DELAY_MS = 400;

/** The dialog's id among the windows that block a sheet (useSheetShown). */
const DIALOG_WINDOW = 'app-dialog';

/**
 * Rejection for dialogs still open when the provider unmounts (the app is
 * tearing down, or an ErrorBoundary replaced the tree). Tagged so the error
 * log records it as a consequence, never as the unhandled cause (M5).
 * platform/errorLog sits below ui, so it matches the `name`, not the class.
 * @internal test
 */
export class DialogUnmountedError extends Error {
  constructor() {
    super('Dialog provider unmounted');
    this.name = 'DialogUnmountedError';
  }
}

/** What the dialog view draws; the provider owns the queue and the promises. */
export interface DialogViewProps {
  visible: boolean;
  dialog: DialogDisplay | null;
  /**
   * 'ok' and 'cancel' are the buttons; 'dismissed' is the backdrop, Android back or the escape
   * gesture; `{option}` is the index of the option tapped in an options choice.
   */
  onClose: (result: CloseResult) => void;
}

interface DialogProviderProps {
  children: ReactNode;
  /**
   * Draws the dialog. Passed in (App passes components/molecules/DialogView)
   * so this context does not import UI components (M9).
   */
  DialogView: React.ComponentType<DialogViewProps>;
}

export const DialogProvider: React.FC<DialogProviderProps> = ({children, DialogView}) => {
  const [visible, setVisible] = useState(false);
  const [display, setDisplay] = useState<InternalDialog | null>(null);
  const activeRef = useRef<InternalDialog | null>(null);
  const queueRef = useRef<InternalDialog[]>([]);
  const dismissingRef = useRef(false);
  const showNextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const present = useCallback((dialog: InternalDialog) => {
    activeRef.current = dialog;
    // G-08: while a dialog is up no sheet may be presented over it (iOS refuses a second Modal).
    markSheetShown(DIALOG_WINDOW, true);
    setDisplay(dialog);
    setVisible(true);
  }, []);

  const showNext = useCallback(() => {
    showNextTimerRef.current = null;
    dismissingRef.current = false;
    if (queueRef.current.length > 0) {
      const next = queueRef.current.shift();
      if (next) {
        present(next);
        return;
      }
    }
    activeRef.current = null;
    // The last dialog's fade-out is over: its Modal is gone.
    markSheetShown(DIALOG_WINDOW, false);
  }, [present]);

  // Idempotent (M5, v2.7.1): a second tap during the fade used to schedule
  // showNext twice, and with a dialog queued the second call cleared
  // activeRef under the dialog it had just presented — its OK then resolved
  // nothing and the caller's `await showDialog()` never resumed.
  const dismiss = useCallback(
    (result: CloseResult) => {
      const active = activeRef.current;
      if (!active) {
        return;
      }
      active.resolve(result);
      activeRef.current = null;
      dismissingRef.current = true;
      setVisible(false);
      showNextTimerRef.current = setTimeout(showNext, DISMISS_DELAY_MS);
    },
    [showNext],
  );

  // A dialog still open (or queued) when the provider goes away would leave
  // its caller awaiting forever; reject instead so the caller's error path runs.
  useEffect(
    () => () => {
      if (showNextTimerRef.current) {
        clearTimeout(showNextTimerRef.current);
      }
      // Full reset, so a remount of this instance (Fast Refresh) starts clean.
      showNextTimerRef.current = null;
      dismissingRef.current = false;
      markSheetShown(DIALOG_WINDOW, false);
      const pending = [activeRef.current, ...queueRef.current];
      activeRef.current = null;
      queueRef.current = [];
      for (const dialog of pending) {
        dialog?.reject(new DialogUnmountedError());
      }
    },
    [],
  );

  const enqueue = useCallback(
    (dialog: InternalDialog) => {
      if (activeRef.current || dismissingRef.current) {
        queueRef.current.push(dialog);
      } else {
        present(dialog);
      }
    },
    [present],
  );

  const showDialog = useCallback(
    (config: DialogConfig): Promise<boolean> => {
      return new Promise((resolve, reject) => {
        enqueue({...config, resolve: result => resolve(result === 'ok'), reject, showCancel: true});
      });
    },
    [enqueue],
  );

  const showChoice = useCallback(
    (config: ChoiceConfig | OptionsConfig<string>): Promise<string | null> => {
      return new Promise((resolve, reject) => {
        if ('options' in config) {
          const {options, ...rest} = config;
          enqueue({
            ...rest,
            options: options.map(option => option.label),
            // A button is an option's index; Cancel and any dismiss pick nothing.
            resolve: result => resolve(typeof result === 'object' ? (options[result.option]?.key ?? null) : null),
            reject,
            showCancel: true,
          });
          return;
        }
        enqueue({
          ...config,
          resolve: result => resolve(typeof result === 'object' ? null : result),
          reject,
          showCancel: true,
          choice: true,
        });
      });
    },
    [enqueue],
  ) as ShowChoice; // Safe: the body returns ChoiceResult for ChoiceConfig and an option key or null for options.

  const showAlert = useCallback(
    (config: AlertConfig): Promise<void> => {
      return new Promise((resolve, reject) => {
        enqueue({
          ...config,
          resolve: () => resolve(),
          reject,
          showCancel: false,
        });
      });
    },
    [enqueue],
  );

  const contextValue = useMemo(() => ({showDialog, showChoice, showAlert}), [showDialog, showChoice, showAlert]);

  return (
    <DialogContext.Provider value={contextValue}>
      {children}
      <DialogView visible={visible} dialog={display} onClose={dismiss} />
    </DialogContext.Provider>
  );
};

export const useDialog = (): DialogContextType => {
  const context = useContext(DialogContext);
  if (context === undefined) {
    throw new Error('useDialog must be used within a DialogProvider');
  }
  return context;
};
