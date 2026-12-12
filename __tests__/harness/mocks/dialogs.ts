/**
 * The app's dialogs for suites about what a hook or component says and asks:
 * an alert is recorded and dismissed at once; a confirm is recorded and
 * answered with what the suite set (yes unless told otherwise). A two-choice
 * dialog (`showChoice`) reads the same answers: true = 'ok', false = 'cancel',
 * and 'dismissed' is a backdrop tap / back (X1). A choice between options
 * (F11) reads an option's key as that option, true as the first option, and
 * anything else (false, 'cancel', 'dismissed', null) as Cancel: null.
 *
 *   jest.mock('<…>/src/ui/context/DialogContext', () => require('<…>/harness/mocks/dialogs').dialogContextMock());
 */
interface Said {
  type?: string;
  tone?: 'neutral' | 'danger';
  message: string;
  okLabel?: string;
  cancelLabel?: string;
  options?: readonly {key: string; label: string}[];
}

/** A confirm's answer (true = OK), a two-choice dialog's result, or an option's key (null = Cancel). */
type Answer = boolean | 'ok' | 'cancel' | 'dismissed' | (string & {}) | null;

const said: Said[] = [];
let nextAnswer: Answer = true;
const queued: Answer[] = [];

/** Every alert and confirm shown so far, as "type: message". */
export const dialogsSaid = (): string[] => said.map(({type, message}) => `${type ?? 'info'}: ${message}`);

/** How the next confirm is answered. */
export const answerNextDialog = (confirmed: Answer): void => {
  nextAnswer = confirmed;
};

/** How the next confirms are answered, in order; after them, yes again. */
export const answerDialogs = (answers: Answer[]): void => {
  queued.splice(0, queued.length, ...answers);
};

/** Every dialog shown so far with the labels of its two buttons. */
export const dialogsShown = (): Said[] => [...said];

let alertsHeld = false;

/**
 * Alerts shown from now on are never dismissed, as on iOS when the app's dialog cannot be
 * presented over a system sheet still on screen (IOS-6): the caller's await never returns.
 */
export const holdAlerts = (): void => {
  alertsHeld = true;
};

export const resetDialogs = (): void => {
  said.length = 0;
  queued.length = 0;
  nextAnswer = true;
  alertsHeld = false;
};

const showAlert = (config: Said): Promise<void> => {
  said.push(config);
  return alertsHeld ? new Promise<void>(() => undefined) : Promise.resolve();
};
const nextOf = (): Answer => {
  const fromQueue = queued.shift();
  if (fromQueue !== undefined) {
    return fromQueue;
  }
  const answer = nextAnswer;
  nextAnswer = true;
  return answer;
};
const showDialog = async (config: Said): Promise<boolean> => {
  said.push(config);
  const answer = nextOf();
  return answer === true || answer === 'ok';
};
const showChoice = async (config: Said): Promise<string | null> => {
  said.push(config);
  const answer = nextOf();
  if (config.options) {
    const picked = answer === true ? config.options[0] : config.options.find(option => option.key === answer);
    return picked?.key ?? null;
  }
  return answer === true ? 'ok' : answer === false ? 'cancel' : answer;
};

/** The module as the app uses it: a provider that only passes its children through, and the hook. */
export const dialogContextMock = () => ({
  useDialog: () => ({showAlert, showDialog, showChoice}),
  DialogProvider: ({children}: {children: unknown}) => children,
});
