/**
 * One control for two or three choices (design audit 2026-12, X12, T3).
 * SegmentedTabs, Segments, EntryKindSwitch and TrendRangeSwitch drew the same
 * thing four ways (26, 44 and 45 dp tall, tab, button or radio to screen
 * readers). One SegmentedControl now: the selected choice on `primaryText`
 * with an `onInk` label, the rest on `controlFill`; tabs at the top of a
 * screen, radios in a form; a 48 box to touch (F77: a slop did not count).
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {Platform, StyleSheet, type StyleProp, type TextStyle, type ViewStyle} from 'react-native';
import {SegmentedControl} from '../../../../src/ui/molecules/SegmentedControl';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const mockWindow = {width: 390, height: 844, scale: 3, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
beforeEach(() => {
  mockWindow.fontScale = 1;
});

const flat = (style: unknown): ViewStyle => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

const ways = [
  {key: 'held', label: 'Held'},
  {key: 'owed', label: 'Owed'},
] as const;

it('is a radio group in a form: the chosen one is checked and drawn in ink', async () => {
  const colors = await themeColors();
  const onChange = jest.fn();
  await renderWithTheme(<SegmentedControl options={ways} value="held" onChange={onChange} />);
  expect(screen.root?.props['accessibilityRole']).toBe('radiogroup');
  const held = screen.getByRole('radio', {name: 'Held', checked: true});
  expect(flat(held.props['style']).backgroundColor).toBe(colors.primaryText);
  expect(StyleSheet.flatten(screen.getByText('Held').props['style'] as StyleProp<TextStyle>)?.color).toBe(colors.onInk); // a Text's style prop
  const owed = screen.getByRole('radio', {name: 'Owed', checked: false});
  expect(flat(owed.props['style']).backgroundColor).toBe(colors.controlFill);
  await fireEvent.press(owed);
  expect(onChange).toHaveBeenCalledWith('owed');
});

it('is a tab list at the top of a screen, with counts said with their tab', async () => {
  jest.replaceProperty(Platform, 'OS', 'android'); // F100: iOS draws the tabs as buttons in a tab bar
  await renderWithTheme(
    <SegmentedControl
      semantics="tabs"
      options={[
        {key: 'expense', label: 'Expense', count: 16},
        {key: 'income', label: 'Income', count: 2},
      ]}
      value="expense"
      onChange={jest.fn()}
    />,
  );
  expect(screen.root?.props['accessibilityRole']).toBe('tablist');
  expect(screen.getByRole('tab', {name: 'common.fieldValue', selected: true})).toBeTruthy();
  expect(screen.getByText('16')).toBeTruthy();
});

it('does not call back when the chosen one is pressed again', async () => {
  const onChange = jest.fn();
  await renderWithTheme(<SegmentedControl options={ways} value="held" onChange={onChange} />);
  await fireEvent.press(screen.getByRole('radio', {name: 'Held'}));
  expect(onChange).not.toHaveBeenCalled();
});

it('says a short label in full', async () => {
  await renderWithTheme(
    <SegmentedControl
      options={[
        {key: 6, label: '6M', spoken: '6 months'},
        {key: 12, label: '1Y', spoken: '12 months'},
      ]}
      value={6}
      onChange={jest.fn()}
    />,
  );
  expect(screen.getByRole('radio', {name: '6 months', checked: true})).toBeTruthy();
});

// F77 (manual-2026-12, A-099): a slop does not count to TalkBack, VoiceOver or uiautomator, which
// measured the 40 segments at 40. The box itself is 48 now, in the same 48 row (no slop, no padding).
it('draws each choice as a box at least 48 tall, with no slop', async () => {
  await renderWithTheme(<SegmentedControl options={ways} value="held" onChange={jest.fn()} />);
  const held = screen.getByRole('radio', {name: 'Held'});
  expect(flat(held.props['style']).minHeight).toBeGreaterThanOrEqual(48);
  expect(held.props['hitSlop']).toBeUndefined();
  expect(flat(held.parent?.props['style']).paddingVertical ?? 0).toBe(0); // the choices' row holds each box directly
});

// T3 (design audit 2026-12): in a chart card's corner (Trends' 3M / 6M / 1Y) the touch box is
// the control itself with a 32 pill drawn inside it; F77: the box is 48 × 48, with no slop.
it('as wide as its labels, each choice is a 48 × 48 box drawing a 32 pill', async () => {
  const colors = await themeColors();
  await renderWithTheme(<SegmentedControl options={ways} value="held" onChange={jest.fn()} width="content" />);
  const held = screen.getByRole('radio', {name: 'Held'});
  const box = flat(held.props['style']);
  expect(box).toMatchObject({minHeight: 48, minWidth: 48});
  expect(held.props['hitSlop']).toBeUndefined();
  const pill = screen.getByTestId('segment-pill-held');
  expect(flat(pill.props['style'])).toMatchObject({minHeight: 32, backgroundColor: colors.primaryText});
  expect(box.backgroundColor).toBeUndefined();
});

// F100 (manual-2026-12, I-026): React Native gives the `tab` role no UIKit trait, so VoiceOver met the
// Spent / Money in switch as an untyped element. On iOS the list is a tab bar of buttons, each saying
// whether it is the selected one; Android keeps TalkBack's tabs.
describe.each([
  ['ios', 'tabbar', 'button'],
  ['android', 'tablist', 'tab'],
] as const)('tabs on %s', (os, list, role) => {
  it(`is a ${list} of ${role}s with their selected state`, async () => {
    jest.replaceProperty(Platform, 'OS', os);
    await renderWithTheme(
      <SegmentedControl
        semantics="tabs"
        options={[
          {key: 'spent', label: 'Spent'},
          {key: 'in', label: 'Money in'},
        ]}
        value="spent"
        onChange={jest.fn()}
      />,
    );
    expect(screen.root?.props['accessibilityRole']).toBe(list);
    expect(screen.getByRole(role, {name: 'Spent', selected: true})).toBeTruthy();
    expect(screen.getByRole(role, {name: 'Money in', selected: false})).toBeTruthy();
  });
});
afterEach(() => jest.restoreAllMocks());

it('locks the others when disabled, and says so', async () => {
  const onChange = jest.fn();
  await renderWithTheme(<SegmentedControl options={ways} value="held" onChange={onChange} disabled />);
  const owed = screen.getByRole('radio', {name: 'Owed'});
  expect(owed.props['accessibilityState']).toEqual(expect.objectContaining({disabled: true}));
  await fireEvent.press(owed);
  expect(onChange).not.toHaveBeenCalled();
});

// F78 rest (I-042, TRD-026): at the largest text "Trends" split into "Trend" / "s" in a half-width
// segment. The text is never shrunk (type scale at 4/4): the choices stack, each the full width.
describe('at the largest text size', () => {
  it('stacks the choices one under another, each the full width, so a word is never split', async () => {
    mockWindow.fontScale = 3.1;
    await renderWithTheme(<SegmentedControl options={ways} value="held" onChange={jest.fn()} />);
    const held = screen.getByRole('radio', {name: 'Held'});
    expect(flat(held.parent?.props['style']).flexDirection).toBe('column');
    expect(flat(held.props['style']).flex).toBeUndefined();
    expect(flat(held.props['style']).minHeight).toBeGreaterThanOrEqual(48);
  });

  it('stays a row where it sits in a bar of fixed height (the form bar), which a stack would spill out of', async () => {
    mockWindow.fontScale = 3.1;
    await renderWithTheme(
      <SegmentedControl options={ways} value="held" onChange={jest.fn()} stackAtLargeText={false} />,
    );
    expect(flat(screen.getByRole('radio', {name: 'Held'}).parent?.props['style']).flexDirection).toBe('row');
  });

  it('keeps the choices side by side at the usual sizes', async () => {
    await renderWithTheme(<SegmentedControl options={ways} value="held" onChange={jest.fn()} />);
    const held = screen.getByRole('radio', {name: 'Held'});
    expect(flat(held.parent?.props['style']).flexDirection).toBe('row');
    expect(flat(held.props['style']).flex).toBe(1);
  });
});
