import {useSyncExternalStore} from 'react';

/**
 * Which app sheets (CustomBottomSheet) are up: from the library's open until
 * its close, which on iOS comes once the sheet's Modal is really gone.
 *
 * Why it is kept (G-08): the app's dialog is a Modal presented from the root,
 * and on iOS the root cannot present a second Modal while it presents a
 * sheet's. The dialog is refused, stays invisible, and the app froze after
 * the sheet closed. What zero says unasked waits until no sheet is up. The
 * dialog marks itself here too ('app-dialog', DialogContext), so a sheet zero
 * opens unasked waits for it the same way.
 */
const shown = new Set<string>();
const listeners = new Set<() => void>();

export const markSheetShown = (sheetId: string, up: boolean): void => {
  if (shown.has(sheetId) === up) {
    return;
  }
  if (up) {
    shown.add(sheetId);
  } else {
    shown.delete(sheetId);
  }
  listeners.forEach(listener => listener());
};

/** @internal test */
export const getAnySheetShown = (): boolean => shown.size > 0;

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Whether any app sheet is up now. */
export const useAnySheetShown = (): boolean => useSyncExternalStore(subscribe, getAnySheetShown, getAnySheetShown);
