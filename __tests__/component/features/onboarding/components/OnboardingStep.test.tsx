/**
 * O7 + O9 (design audit 2026-12): one layout for every onboarding step. A
 * fixed 48 control row on top (so the title never moves when it is empty),
 * the title at `screenTitle` 24/30 a fixed 24 under it, the subtitle, the
 * body and the footer button. Every step after Welcome has a 48 back control
 * that goes back one step.
 */
import React from 'react';
import {Keyboard, KeyboardAvoidingView, Platform, StyleSheet, Text, type KeyboardEvent} from 'react-native';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import {OnboardingStep} from '../../../../../src/features/onboarding/components/OnboardingStep';
import {renderWithTheme} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/atoms/Icons', () => {
  const {View} = require('react-native');
  return {Icon: ({name}: {name: string}) => <View testID={`icon-${name}`} />};
});

const footer = <Text>the footer</Text>;

afterEach(() => jest.restoreAllMocks());

it('Welcome has no back control, but keeps the 48 row so its title sits where every other title does', async () => {
  await renderWithTheme(
    <OnboardingStep title="Welcome" subtitle="Count every penny. Privately." footer={footer}>
      <Text>body</Text>
    </OnboardingStep>,
  );
  expect(screen.queryByRole('button', {name: 'common.goBack'})).toBeNull();
  expect(StyleSheet.flatten(screen.getByTestId('onboarding-top-row').props['style'])).toEqual(
    expect.objectContaining({minHeight: 48}),
  );
  const title = screen.getByRole('header', {name: 'Welcome'});
  expect(StyleSheet.flatten(title.props['style'])).toEqual(
    expect.objectContaining({fontSize: 24, lineHeight: 30, marginTop: 24}),
  );
  expect(screen.getByText('Count every penny. Privately.')).toBeTruthy();
  expect(screen.getByText('body')).toBeTruthy();
  expect(screen.getByText('the footer')).toBeTruthy();
});

it('a later step has a 48 back control that goes back one step', async () => {
  const onBack = jest.fn();
  await renderWithTheme(<OnboardingStep title="Choose your currency" onBack={onBack} footer={footer} />);
  const back = screen.getByRole('button', {name: 'common.goBack'});
  expect(StyleSheet.flatten(back.props['style'])).toEqual(expect.objectContaining({width: 48, height: 48}));
  await fireEvent.press(back);
  expect(onBack).toHaveBeenCalledTimes(1);
});

it('the back glyph is the platform’s, as on every pushed bar', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  await renderWithTheme(<OnboardingStep title="t" onBack={jest.fn()} footer={footer} />);
  expect(screen.getByTestId('icon-chevron-left')).toBeTruthy();
});

it('a step can put its own control (Skip) at the end of the top row', async () => {
  await renderWithTheme(<OnboardingStep title="t" onBack={jest.fn()} topEnd={<Text>Skip</Text>} footer={footer} />);
  expect(screen.getByText('Skip')).toBeTruthy();
});

// Device pass 2026-12-05: on a scrolling step (the name) the back box hangs 12 into the gutter,
// past the ScrollView's edge, which clipped it to 36 wide on Android (48 on the steps that do not
// scroll). The control row sits above the scroll on every step, so the hang stays in the screen's
// own padding.
it('the back control is never inside the scroll, so its 48 box is not clipped', async () => {
  await renderWithTheme(<OnboardingStep title="What should we call you?" onBack={jest.fn()} footer={footer} />);
  const back = screen.getByRole('button', {name: 'common.goBack'});
  let node = back.parent;
  while (node) {
    expect(node.type).not.toBe('RCTScrollView');
    node = node.parent;
  }
  expect(screen.getByTestId('onboarding-top-row')).toBeTruthy();
});

// Fix run F1, F05 (A-003, I-007): at the largest text sizes the body-size subtitle grew past the
// capped title, and a fixed 48 row clipped a Skip that had grown taller than it.
it('never draws the subtitle larger than the title at the largest text size', async () => {
  await renderWithTheme(<OnboardingStep title="What should we call you?" subtitle="Your name" footer={footer} />);
  const title = screen.getByRole('header', {name: 'What should we call you?'});
  const subtitle = screen.getByText('Your name');
  const largest = (node: typeof title) =>
    StyleSheet.flatten(node.props['style']).fontSize * (node.props['maxFontSizeMultiplier'] ?? Infinity);
  expect(largest(subtitle)).toBeLessThanOrEqual(largest(title));
});

it('the top row grows with a control that large text has made taller than 48', async () => {
  await renderWithTheme(<OnboardingStep title="t" topEnd={<Text>Skip</Text>} footer={footer} />);
  const row = StyleSheet.flatten(screen.getByTestId('onboarding-top-row').props['style']);
  expect(row.height).toBeUndefined();
  expect(row.minHeight).toBe(48);
});

// Fix run F1, F09 (I-005): on the step whose body scrolls itself (the currency grid) the footer sat
// in a plain View, so the keyboard covered Continue.
describe('keeps the footer above the keyboard when the body scrolls itself', () => {
  it('on iOS, the body and footer sit in a frame that avoids the keyboard', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    // The host view does not carry `behavior`; record what the frame component is given.
    const RealFrame = KeyboardAvoidingView;
    const given: Array<React.ComponentProps<typeof KeyboardAvoidingView>> = [];
    const RecordingFrame = (props: React.ComponentProps<typeof KeyboardAvoidingView>) => {
      given.push(props);
      return <RealFrame {...props} />;
    };
    jest
      .spyOn(require('react-native') as typeof import('react-native'), 'KeyboardAvoidingView', 'get')
      .mockReturnValue(RecordingFrame as unknown as typeof KeyboardAvoidingView); // renders the real one
    await renderWithTheme(
      <OnboardingStep title="Choose your currency" scroll={false} footer={footer}>
        <Text>grid</Text>
      </OnboardingStep>,
    );
    expect(given.at(-1)).toEqual(expect.objectContaining({behavior: 'padding', enabled: true, testID: 'form-frame'}));
    expect(within(screen.getByTestId('form-frame')).getByText('the footer')).toBeTruthy();
  });

  it('on Android, the frame is lifted by the height the keyboard reports', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const listeners = new Map<string, (event: KeyboardEvent) => void>();
    jest.spyOn(Keyboard, 'addListener').mockImplementation((name, listener) => {
      listeners.set(name, listener as (event: KeyboardEvent) => void); // the two events the frame follows
      return {remove: () => listeners.delete(name)} as ReturnType<typeof Keyboard.addListener>; // what the frame calls
    });
    await renderWithTheme(
      <OnboardingStep title="Choose your currency" scroll={false} footer={footer}>
        <Text>grid</Text>
      </OnboardingStep>,
    );
    const lift = () => StyleSheet.flatten(screen.getByTestId('form-frame').props['style']).paddingBottom;
    expect(lift()).toBe(0);
    await act(async () => {
      listeners.get('keyboardDidShow')?.({endCoordinates: {height: 300}} as KeyboardEvent); // only the height is read
    });
    expect(lift()).toBe(300);
    await act(async () => {
      listeners.get('keyboardDidHide')?.({endCoordinates: {height: 0}} as KeyboardEvent); // only the height is read
    });
    expect(lift()).toBe(0);
  });
});
