/**
 * manual-2026-12 F154 (ruling C35): a lone info-alert button reads OK, not Done.
 * M28 (v2.7.1): the dialog read as a single "Close" button — the scrim was a
 * labelled button wrapping the card — so screen readers never reached the
 * message or OK/Cancel of any confirmation, and nothing announced on open.
 *
 * X1 (design audit 2026-12): no coloured bar; a neutral Cancel; a danger
 * dialog's confirm carries its verb; the escape gesture is a dismiss.
 * Phase 2 (B1 spec C, X5): Cancel is the `secondary` button drawn on
 * `controlFill`, so it shows on the card (it had no visible fill).
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {AccessibilityInfo, StyleSheet} from 'react-native';
import {DialogView} from '../../../../src/ui/molecules/DialogView';
import {renderWithTheme, themeColors} from '../../../harness/render';
import {setMockTranslations} from '../../../harness/mocks/reactI18next';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
beforeAll(() => setMockTranslations({'dialog.spoken': '{{type}}: {{message}}'}));

const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
beforeEach(() => {
  mockWindow.fontScale = 1;
});

type Shown = React.ComponentProps<typeof DialogView>['dialog'];

const show = async (
  onClose = jest.fn(),
  dialog: Shown = {type: 'warning', message: 'Settle ₹500 with Ravi?', showCancel: true},
) => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  await renderWithTheme(<DialogView visible dialog={dialog} onClose={onClose} />);
  // Host elements only (what assistive tech sees).
  const all = screen.container.queryAll(() => true);
  return {all, onClose, announce};
};

it('no wrapper is one big button: nothing labelled "Close" grabs the card', async () => {
  const {all} = await show();
  expect(screen.queryByLabelText('common.close', {includeHiddenElements: true})).toBeNull();
  // Every pressable wrapper around the card is hidden from assistive tech itself.
  const wrappers = all.filter(
    node => typeof node.props['onClick'] === 'function' && node.props['accessibilityRole'] === undefined,
  );
  // And not focusable on Android either: a clickable wrapper gathers its
  // children's text and TalkBack read the message twice (seen on the Moto).
  expect(wrappers.length).toBeGreaterThanOrEqual(2);
  expect(wrappers.every(node => node.props['accessible'] === false)).toBe(true);
  expect(wrappers.every(node => node.props['importantForAccessibility'] === 'no')).toBe(true);
});

it('the message is an alert that says what kind of dialog it is, read once when focus lands on it', async () => {
  const {all, announce} = await show();
  const alert = screen.getByRole('alert');
  expect(alert.props['accessibilityLabel']).toBe('dialog.typeWarning: Settle ₹500 with Ravi?');
  // The modal window moves focus to its first readable element, which reads it;
  // an announcement or a live region on top made TalkBack say it twice.
  const readable = all.filter(node => node.props['accessibilityLabel'] || node.props['accessibilityRole']);
  expect(readable[0]).toBe(alert);
  expect(announce).not.toHaveBeenCalled();
  expect(alert.props['accessibilityLiveRegion']).toBeUndefined();
});

it('both buttons are reachable, and the escape gesture cancels', async () => {
  const {all, onClose} = await show();
  expect(screen.getAllByRole('button').map(n => n.props['accessibilityLabel'])).toEqual(['common.cancel', 'common.ok']);
  const modalCard = all.find(node => node.props['accessibilityViewIsModal'] === true);
  if (!modalCard) {
    throw new Error('no modal card');
  }
  await fireEvent(modalCard, 'accessibilityEscape');
  expect(onClose).toHaveBeenCalledWith('dismissed');
});

it('Cancel and OK report their own results', async () => {
  const {onClose} = await show();
  await fireEvent.press(screen.getByRole('button', {name: 'common.cancel'}));
  expect(onClose).toHaveBeenLastCalledWith('cancel');
  await fireEvent.press(screen.getByRole('button', {name: 'common.ok'}));
  expect(onClose).toHaveBeenLastCalledWith('ok');
});

/** Every host node's flattened background colour. */
const backgrounds = (all: ReturnType<typeof screen.container.queryAll>) =>
  all.map(node => StyleSheet.flatten(node.props['style'])?.backgroundColor).filter(Boolean);

it('a danger dialog: the confirm is a button with its verb, filled `danger`; Cancel is neutral; no colour bar', async () => {
  const {all} = await show(jest.fn(), {
    type: 'warning',
    tone: 'danger',
    message: 'Delete all data?',
    okLabel: 'Delete everything',
    showCancel: true,
  });
  expect(screen.getByRole('button', {name: 'Delete everything'})).toBeTruthy();
  const colors = await themeColors();
  const fills = backgrounds(all);
  // Only the confirm is filled `danger` (today's value is the old red, so count it):
  // the old dialog also drew a red Cancel, a green OK and a type-coloured bar.
  expect(fills.filter(fill => fill === colors.danger)).toHaveLength(1);
  expect(fills).not.toContain(colors.positive);
  expect(fills).not.toContain(colors.attention);
  expect(fills).not.toContain(colors.positiveFill);
});

it('Cancel is drawn on controlFill, a visible fill on the card', async () => {
  // The palette first: it renders a tree of its own, which would replace the dialog's.
  const colors = await themeColors();
  const {all} = await show();
  const cancel = screen.getByRole('button', {name: 'common.cancel'});
  const inner = cancel.children[0];
  const fill =
    typeof inner === 'string' || inner === undefined
      ? undefined
      : StyleSheet.flatten(inner.props['style']).backgroundColor;
  expect(fill).toBe(colors.controlFill);
  expect(colors.controlFill).not.toBe(colors.secondaryAccent);
  expect(backgrounds(all)).toContain(colors.secondaryAccent);
});

it('the message is left-aligned', async () => {
  await show();
  expect(StyleSheet.flatten(screen.getByRole('alert').props['style'])?.textAlign).toBe('left');
});

it('labels a lone info-alert button OK unless told otherwise', async () => {
  await show(jest.fn(), {type: 'success', message: 'Saved', showCancel: false});
  expect(screen.getAllByRole('button').map(n => n.props['accessibilityLabel'])).toEqual(['common.ok']);
});

it('the buttons stack, confirm on top, at large text', async () => {
  mockWindow.fontScale = 1.5;
  await show();
  expect(screen.getAllByRole('button').map(n => n.props['accessibilityLabel'])).toEqual(['common.ok', 'common.cancel']);
});

it('the buttons stack, confirm on top, when a label is longer than 14 characters', async () => {
  await show(jest.fn(), {message: 'Delete?', tone: 'danger', okLabel: 'Delete everything', showCancel: true});
  expect(screen.getAllByRole('button').map(n => n.props['accessibilityLabel'])).toEqual([
    'Delete everything',
    'common.cancel',
  ]);
});

it('a two-choice dialog draws both buttons as neutral peers (X1: neither choice is pushed)', async () => {
  const {all} = await show(jest.fn(), {
    message: 'Remove this budget?',
    okLabel: 'From now on',
    cancelLabel: 'This month',
    showCancel: true,
    choice: true,
  });
  const colors = await themeColors();
  // No ink-filled confirm: the two buttons share one fill.
  expect(backgrounds(all)).not.toContain(colors.primaryText);
  // Both buttons share the one control fill on the card: no button filled differently.
  expect(backgrounds(all).filter(fill => fill === colors.controlFill)).toHaveLength(2);
  expect(backgrounds(all).filter(fill => fill === colors.secondaryAccent)).toHaveLength(1);
});

// I-401 (BAK-019, F78): at the largest text "Turn off automatic backup?" ran off both ends of an 874 pt
// screen; it did not scroll and Cancel was never reachable. The card is kept inside the window and
// everything in it scrolls: the message, the bullets and both buttons.
it('keeps the card inside the window and scrolls the message and both buttons at the largest text', async () => {
  mockWindow.fontScale = 3.1;
  await show(jest.fn(), {
    type: 'warning',
    message: 'Turn off automatic backup? zero stops writing a backup each day.',
    okLabel: 'Turn off',
    showCancel: true,
    tone: 'danger',
  });
  const scroll = screen.getByTestId('dialog-scroll');
  const inside = (node: ReturnType<typeof screen.getByRole>) => {
    for (let up = node.parent; up; up = up.parent) {
      if (up === scroll) return true;
    }
    return false;
  };
  expect(inside(screen.getByRole('alert'))).toBe(true);
  expect(inside(screen.getByRole('button', {name: 'Turn off'}))).toBe(true);
  expect(inside(screen.getByRole('button', {name: 'common.cancel'}))).toBe(true);
  const card = StyleSheet.flatten(screen.getByTestId('dialog-card').props['style']);
  expect(card.maxHeight).toBeLessThanOrEqual(mockWindow.height);
});
