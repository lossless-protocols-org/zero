/**
 * M5 (v2.7.1): `dismiss` was not idempotent. A double tap on OK during the
 * 400 ms fade scheduled `showNext` twice; with a dialog queued, the second
 * call cleared `activeRef` under the dialog it had just presented, so that
 * dialog's OK resolved nothing and its caller's `await showDialog()` (the
 * delete-all gate, settle-up, budget remove) never resumed. Pending promises
 * are now also rejected if the provider unmounts.
 *
 * X1 (design audit 2026-12): `showChoice` keeps a dismiss (escape, Android
 * back, backdrop) apart from the Cancel button, so a stray tap never picks a
 * second choice; `showDialog` still reads a dismiss as `false`.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import {DialogProvider, DialogUnmountedError, useDialog} from '../../../../src/ui/context/DialogContext';
import {DialogView} from '../../../../src/ui/molecules/DialogView';
import {getAnySheetShown} from '../../../../src/ui/hooks/useSheetShown';
import {ThemeProvider} from '../../../../src/ui/context/ThemeContext';
import {handlerOf} from '../../../harness/handlers';

type DialogApi = ReturnType<typeof useDialog>;
const holder: {api: DialogApi | null} = {api: null};

const Capture = () => {
  holder.api = useDialog();
  return null;
};

const api = (): DialogApi => {
  if (!holder.api) {
    throw new Error('provider not mounted');
  }
  return holder.api;
};

const wait = (ms: number) => act(() => new Promise<void>(resolve => setTimeout(() => resolve(), ms)));

/** The OK button of the dialog on screen (the last one, while one fades out). */
const okButton = () => screen.getAllByLabelText('common.ok').at(-1) ?? screen.getByLabelText('common.ok');

const mount = () =>
  render(
    <ThemeProvider>
      <DialogProvider DialogView={DialogView}>
        <Capture />
      </DialogProvider>
    </ThemeProvider>,
  );

describe('DialogContext', () => {
  // G-08: on iOS no second Modal can be presented over the dialog's; what zero says unasked (a sheet)
  // waits while the dialog is up, including its fade-out.
  it('counts as up from its show until its fade-out is over', async () => {
    await mount();
    expect(getAnySheetShown()).toBe(false);
    await act(() => {
      void api().showDialog({message: 'first'});
    });
    expect(getAnySheetShown()).toBe(true);
    await fireEvent.press(okButton());
    expect(getAnySheetShown()).toBe(true);
    await wait(450);
    expect(getAnySheetShown()).toBe(false);
  });

  it('OK tapped twice during the fade still lets the queued dialog resolve', async () => {
    await mount();
    const settled: string[] = [];
    let first: Promise<boolean> | undefined;
    let second: Promise<boolean> | undefined;
    await act(() => {
      first = api().showDialog({message: 'first'});
      second = api().showDialog({message: 'second'});
    });
    void first?.then(v => settled.push(`first:${v}`));
    void second?.then(v => settled.push(`second:${v}`));

    // The double tap, inside the 400 ms fade: the same OK handler twice before React re-renders.
    const ok = handlerOf(okButton(), 'onPress');
    await act(() => {
      ok();
      ok();
    });
    await wait(450);
    expect(settled).toEqual(['first:true']);

    await fireEvent.press(okButton()); // OK on the queued dialog
    await wait(10);
    expect(settled).toEqual(['first:true', 'second:true']);
  });

  it('unmounting the provider rejects every pending dialog promise', async () => {
    const {unmount} = await mount();
    let active: Promise<boolean> | undefined;
    let queued: Promise<void> | undefined;
    await act(() => {
      active = api().showDialog({message: 'active'});
      queued = api().showAlert({message: 'queued'});
    });
    const within = <T,>(promise: Promise<T> | undefined) =>
      Promise.race([promise, new Promise<'still pending'>(resolve => setTimeout(() => resolve('still pending'), 100))]);
    // Listen before the unmount rejects them, as a caller awaiting the dialog does.
    const outcomes = Promise.allSettled([within(active), within(queued)]);
    await unmount();
    for (const outcome of await outcomes) {
      expect(outcome.status === 'rejected' && outcome.reason instanceof DialogUnmountedError).toBe(true);
    }
  });
});

/** The card a screen reader escapes from; its escape gesture is the dismiss path (same handler as backdrop and back). */
const escapeDialog = async () => {
  const card = screen.container.queryAll(node => node.props['accessibilityViewIsModal'] === true).at(-1);
  if (!card) {
    throw new Error('no dialog card');
  }
  await fireEvent(card, 'accessibilityEscape');
};

describe('X1: showChoice', () => {
  it('a dismiss resolves "dismissed", not the Cancel choice', async () => {
    await mount();
    let result: Promise<string> | undefined;
    await act(() => {
      result = api().showChoice({message: 'Keep your data?', okLabel: 'Keep', cancelLabel: 'Start fresh'});
    });
    await escapeDialog();
    await expect(result).resolves.toBe('dismissed');
  });

  it('the two buttons resolve "ok" and "cancel"', async () => {
    await mount();
    let first: Promise<string> | undefined;
    await act(() => {
      first = api().showChoice({message: 'Which?', okLabel: 'Rule', cancelLabel: 'This one'});
    });
    await fireEvent.press(screen.getByRole('button', {name: 'This one'}));
    await expect(first).resolves.toBe('cancel');
    await wait(450);
    let second: Promise<string> | undefined;
    await act(() => {
      second = api().showChoice({message: 'Which?', okLabel: 'Rule', cancelLabel: 'This one'});
    });
    await fireEvent.press(screen.getAllByRole('button', {name: 'Rule'}).at(-1) ?? screen.getByText('Rule'));
    await expect(second).resolves.toBe('ok');
  });

  it('showDialog still reads a dismiss as false', async () => {
    await mount();
    let result: Promise<boolean> | undefined;
    await act(() => {
      result = api().showDialog({message: 'Close it?'});
    });
    await escapeDialog();
    await expect(result).resolves.toBe(false);
  });

  it('a danger dialog must name its verb (compile-time)', () => {
    // Never called: the check is tsc's (`bun run typecheck` covers __tests__).
    const typeOnly = () => {
      // @ts-expect-error tone 'danger' requires okLabel
      void api().showDialog({tone: 'danger', message: 'Delete everything?'});
      void api().showDialog({tone: 'danger', message: 'Delete everything?', okLabel: 'Delete everything'});
    };
    expect(typeof typeOnly).toBe('function');
  });
});

/**
 * F11 (design audit 2026-12): a choice between named options, with Cancel as
 * its own button. An option resolves its key; Cancel and any dismiss resolve
 * null, which the caller reads as "do nothing" (B4 uses it for budget remove).
 */
describe('F11: showChoice with options', () => {
  const options = [
    {key: 'month', label: 'This month only'},
    {key: 'onward', label: 'From December on'},
  ] as const;

  it('an option resolves its own key', async () => {
    await mount();
    let result: Promise<'month' | 'onward' | null> | undefined;
    await act(() => {
      result = api().showChoice({message: 'Remove it?', options});
    });
    await fireEvent.press(screen.getByRole('button', {name: 'From December on'}));
    await expect(result).resolves.toBe('onward');
  });

  it('options stack first, Cancel last on its own button; Cancel resolves null', async () => {
    await mount();
    let result: Promise<'month' | 'onward' | null> | undefined;
    await act(() => {
      result = api().showChoice({message: 'Remove it?', options});
    });
    expect(screen.getAllByRole('button').map(node => node.props['accessibilityLabel'])).toEqual([
      'This month only',
      'From December on',
      'common.cancel',
    ]);
    await fireEvent.press(screen.getByRole('button', {name: 'common.cancel'}));
    await expect(result).resolves.toBeNull();
  });

  it('a dismiss resolves null, and a named Cancel label is used', async () => {
    await mount();
    let result: Promise<'month' | 'onward' | null> | undefined;
    await act(() => {
      result = api().showChoice({message: 'Remove it?', options, cancelLabel: 'Keep it'});
    });
    expect(screen.getByRole('button', {name: 'Keep it'})).toBeTruthy();
    await escapeDialog();
    await expect(result).resolves.toBeNull();
  });
});
