/**
 * The app's dialogs for suites about what a hook or component says and asks:
 * an alert is recorded and dismissed at once; a confirm is recorded and
 * answered with what the suite set (yes unless told otherwise).
 *
 *   jest.mock('<…>/src/ui/context/DialogContext', () => require('<…>/harness/mocks/dialogs').dialogContextMock());
 */
interface Said {
  type?: string;
  message: string;
  okLabel?: string;
  cancelLabel?: string;
}

const said: Said[] = [];
let nextAnswer = true;
const queued: boolean[] = [];

/** Every alert and confirm shown so far, as "type: message". */
export const dialogsSaid = (): string[] => said.map(({type, message}) => `${type ?? 'info'}: ${message}`);

/** How the next confirm is answered. */
export const answerNextDialog = (confirmed: boolean): void => {
  nextAnswer = confirmed;
};

/** How the next confirms are answered, in order; after them, yes again. */
export const answerDialogs = (answers: boolean[]): void => {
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
const showDialog = async (config: Said): Promise<boolean> => {
  said.push(config);
  const fromQueue = queued.shift();
  if (fromQueue !== undefined) {
    return fromQueue;
  }
  const answer = nextAnswer;
  nextAnswer = true;
  return answer;
};

/** The module as the app uses it: a provider that only passes its children through, and the hook. */
export const dialogContextMock = () => ({
  useDialog: () => ({showAlert, showDialog}),
  DialogProvider: ({children}: {children: unknown}) => children,
});
