/**
 * HintDisclosure + useHintSeen (design audit 2026-12, P5-T5; B5 build spec
 * §6): explanatory text shows in full for the first 3 views of its screen,
 * then folds into an (i) (teach) or a permanent chip (required). A view is a
 * focus of the screen, not a render; the count is local (MMKV) and "Delete
 * all data" forgets it (storageInventory). The text is always there for a
 * screen reader.
 */
import React from 'react';
import {StyleSheet, Text} from 'react-native';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {NavigationContext} from '@react-navigation/native';
import {HintDisclosure} from '../../../../src/ui/molecules/HintDisclosure';
import {StorageService} from '../../../../src/platform/storage';
import {wipeUserStorage} from '../../../../src/platform/storageInventory';
import {renderWithTheme} from '../../../harness/render';

const TEXT = 'Money in is new money: a refund is not.';

let seq = 0;
/** A fresh hint id per test: the MMKV mock lives as long as the file. */
const freshId = () => `test_${++seq}`;

/** One view of a screen that shows this hint: mount, then leave. */
const view = async (element: React.ReactElement) => {
  const rendered = await renderWithTheme(element);
  return rendered;
};

it('shows the text in full for the first 3 views, then folds it into an (i) on the 4th', async () => {
  const id = freshId();
  for (let n = 1; n <= 3; n++) {
    const shown = await view(<HintDisclosure id={id} text={TEXT} />);
    expect(screen.getByText(TEXT)).toBeOnTheScreen();
    await shown.unmount();
  }
  await view(<HintDisclosure id={id} text={TEXT} short="Not new money?" />);
  expect(screen.queryByText(TEXT)).toBeNull();
  const info = screen.getByRole('button', {name: 'Not new money?'});
  // Collapsed, a screen reader still has the whole text.
  expect(info.props['accessibilityHint']).toBe(TEXT);
  expect(StyleSheet.flatten(info.props['style'])).toMatchObject({width: 48, height: 48});
});

it('the (i) keeps its whole 48 box inside the hint: none of it hangs where a tap cannot reach (F77)', async () => {
  const id = freshId();
  for (let n = 1; n <= 4; n++) {
    const shown = await view(<HintDisclosure id={id} text={TEXT} testID="hint" />);
    if (n < 4) {
      await shown.unmount();
    }
  }
  const [box] = screen.getByTestId('hint').children; // the (i)'s box, the hint's first child
  const style = typeof box === 'object' && box !== undefined ? (StyleSheet.flatten(box.props['style']) ?? {}) : {};
  expect(style).toMatchObject({minHeight: 48, minWidth: 48});
  expect(style.marginLeft ?? 0).toBeGreaterThanOrEqual(0);
});

it('with no short label, the (i) is named by the text itself', async () => {
  const id = freshId();
  StorageService.setNumber(`hint_seen_${id}`, 3);
  await view(<HintDisclosure id={id} text={TEXT} />);
  expect(screen.getByRole('button', {name: TEXT})).toBeOnTheScreen();
});

it('the (i) opens the text again, read out as it appears', async () => {
  const id = freshId();
  StorageService.setNumber(`hint_seen_${id}`, 3);
  await view(<HintDisclosure id={id} text={TEXT} short="Not new money?" />);
  await fireEvent.press(screen.getByRole('button', {name: 'Not new money?'}));
  expect(screen.getByText(TEXT).props['accessibilityLiveRegion']).toBe('polite');
  await fireEvent.press(screen.getByRole('button', {name: 'Not new money?'}));
  expect(screen.queryByText(TEXT)).toBeNull();
});

it('required: full for 3 views, then a permanent chip with its short words', async () => {
  const id = freshId();
  StorageService.setNumber(`hint_seen_${id}`, 3);
  await view(<HintDisclosure id={id} text={TEXT} short="Plans · not in any total" mode="required" />);
  expect(screen.getByText('Plans · not in any total')).toBeOnTheScreen();
  expect(screen.queryByText(TEXT)).toBeNull();
  const chip = screen.getByRole('button', {name: 'Plans · not in any total'});
  expect(chip.props['accessibilityHint']).toBe(TEXT);
  expect(StyleSheet.flatten(chip.props['style']).minHeight).toBe(48);
});

it('showFor=false renders nothing and does not count a view', async () => {
  const id = freshId();
  await view(<HintDisclosure id={id} text={TEXT} showFor={false} />);
  expect(screen.queryByText(TEXT)).toBeNull();
  expect(screen.toJSON()).toBeNull();
  expect(StorageService.getNumber(`hint_seen_${id}`)).toBeNull();
});

it('counts once per focus of its screen, not once per render', async () => {
  const id = freshId();
  const listeners: Record<string, Array<() => void>> = {focus: [], blur: []};
  let focused = true;
  const navigation = {
    isFocused: () => focused,
    addListener: (event: 'focus' | 'blur', listener: () => void) => {
      listeners[event]?.push(listener);
      return () => undefined;
    },
  };
  const Screen = ({tick}: {tick: number}) => (
    // A stand-in for the screen's navigation: only isFocused and addListener are read.
    <NavigationContext.Provider value={navigation as unknown as React.ContextType<typeof NavigationContext>}>
      <Text>{tick}</Text>
      <HintDisclosure id={id} text={TEXT} />
    </NavigationContext.Provider>
  );
  const shown = await renderWithTheme(<Screen tick={1} />);
  await shown.rerender(<Screen tick={2} />);
  await shown.rerender(<Screen tick={3} />);
  expect(StorageService.getNumber(`hint_seen_${id}`)).toBe(1);
  // Away and back three times: views 2, 3, 4. The 4th folds the text.
  for (let n = 0; n < 3; n++) {
    focused = false;
    await act(() => listeners['blur']?.forEach(listener => listener()));
    focused = true;
    await act(() => listeners['focus']?.forEach(listener => listener()));
  }
  expect(StorageService.getNumber(`hint_seen_${id}`)).toBe(4);
  expect(screen.queryByText(TEXT)).toBeNull();
});

it('"Delete all data" forgets the hints: they teach again whoever uses the app next', () => {
  StorageService.setNumber('hint_seen_transaction.moneyInHint', 9);
  expect(wipeUserStorage()).toContain('hint_seen_transaction.moneyInHint');
});
