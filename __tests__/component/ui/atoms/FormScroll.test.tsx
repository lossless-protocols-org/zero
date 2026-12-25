/**
 * The body of a form screen (2.8): at least the screen's height, growing and
 * scrolling when its content is taller (IOS-1, 2026-11-29), and on
 * Android making room for the keyboard it draws over the window. Before this
 * suite it had 3 of 39 lines covered (audit 2026-11-08 §7.6).
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type KeyboardEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {FormScroll, type FormScrollHandle} from '../../../../src/ui/atoms/FormScroll';

// The window FormScroll measures itself against; each test sets its orientation.
const mockWindow = {width: 360, height: 800, scale: 3, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const flat = (style: unknown) => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host View's style prop

/** Renders a form body in a window of this size, laid out 700 dp tall. */
const show = async (window: {width: number; height: number}) => {
  Object.assign(mockWindow, window);
  await render(
    <FormScroll>
      <Text>Amount</Text>
    </FormScroll>,
  );
  const scrollView = () => {
    const [found] = screen.container.queryAll(node => node.type === 'RCTScrollView');
    if (!found) {
      throw new Error('no ScrollView');
    }
    return found;
  };
  await fireEvent.layout(scrollView(), {height: 700, width: window.width});
  return () => ({scroll: scrollView(), content: flat(screen.getByText('Amount').parent?.props['style'])});
};

afterEach(() => jest.restoreAllMocks());

// IOS-1/IOS-2 (iOS walk 2026-11-29): portrait held the content to exactly the screen's height
// and only scrolled with a keyboard up, so a restore summary pushed Continue off the screen
// with no way to reach it. Jest has no layout engine: this pins the contract (at least the
// screen tall, never held to it, always able to scroll); the Maestro restore flows prove it.
it('portrait: the content fills the screen at least, grows past it, and scrolls', async () => {
  const parts = await show({width: 360, height: 800});
  expect(parts().content.minHeight).toBe(700);
  expect(parts().content.height).toBeUndefined();
  expect(parts().scroll.props['scrollEnabled']).not.toBe(false);
  // A form that fits stays still: no rubber band on a screen with nothing to scroll.
  expect(parts().scroll.props['alwaysBounceVertical']).toBe(false);
});

it('landscape: the content grows past the screen and scrolls', async () => {
  const parts = await show({width: 800, height: 360});
  expect(parts().content.minHeight).toBe(700);
  expect(parts().content.height).toBeUndefined();
  expect(parts().scroll.props['scrollEnabled']).not.toBe(false);
});

it('Android: makes room for the keyboard while it is up, and scrolls while it is', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const listeners: Record<string, (event: KeyboardEvent) => void> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation((type, listener) => {
    listeners[type] = listener as (event: KeyboardEvent) => void;
    return {remove: jest.fn()} as unknown as ReturnType<typeof Keyboard.addListener>; // only remove() is called
  });
  const parts = await show({width: 360, height: 800});
  const padding = () => flat(parts().scroll.props['contentContainerStyle']).paddingBottom;
  expect(padding()).toBe(0);
  await act(() => listeners['keyboardDidShow']?.({endCoordinates: {height: 300}} as KeyboardEvent)); // only the height is read
  expect(padding()).toBe(300);
  expect(parts().scroll.props['scrollEnabled']).not.toBe(false);
  await act(() => listeners['keyboardDidHide']?.({} as KeyboardEvent)); // the event is not read
  expect(padding()).toBe(0);
});

it('iOS adjusts its own insets for the keyboard', async () => {
  const parts = await show({width: 360, height: 800});
  expect(parts().scroll.props['automaticallyAdjustKeyboardInsets']).toBe(true);
});

it('Android: a rotation with the keyboard up reveals the focused field again in the new size', async () => {
  // Found on the Moto (2026-11-09): the keyboard reported its new height before
  // the form had its portrait size, so the field ended above the screen.
  jest.useFakeTimers();
  jest.replaceProperty(Platform, 'OS', 'android');
  const listeners: Record<string, (event: KeyboardEvent) => void> = {};
  jest.spyOn(Keyboard, 'addListener').mockImplementation((type, listener) => {
    listeners[type] = listener as (event: KeyboardEvent) => void;
    return {remove: jest.fn()} as unknown as ReturnType<typeof Keyboard.addListener>; // only remove() is called
  });
  const reveals = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined);
  const parts = await show({width: 800, height: 360});
  await act(() => listeners['keyboardDidShow']?.({endCoordinates: {height: 200}} as KeyboardEvent)); // only the height is read
  await act(() => jest.runOnlyPendingTimers());
  const afterShow = reveals.mock.calls.length;
  expect(afterShow).toBeGreaterThan(0);
  Object.assign(mockWindow, {width: 360, height: 800});
  await fireEvent.layout(parts().scroll, {height: 740, width: 360}); // the portrait size
  await act(() => jest.runOnlyPendingTimers());
  expect(reveals.mock.calls.length).toBeGreaterThan(afterShow);
  jest.useRealTimers();
});

// D-G / AppBar form variant (B5 §1): the primary button is pinned under the form, above the keyboard.
describe('with a pinned footer', () => {
  const showWithFooter = async () => {
    Object.assign(mockWindow, {width: 360, height: 800});
    await render(
      <FormScroll footer={<Text>Add ₹130</Text>}>
        <Text>Amount</Text>
      </FormScroll>,
    );
    const [scroll] = screen.container.queryAll(node => node.type === 'RCTScrollView');
    if (!scroll) {
      throw new Error('no ScrollView');
    }
    await fireEvent.layout(scroll, {height: 640, width: 360});
    return scroll;
  };

  it('draws the footer outside the scrolling content, so it stays put', async () => {
    const scroll = await showWithFooter();
    expect(scroll).not.toContainElement(screen.getByText('Add ₹130'));
    expect(screen.getByTestId('form-footer')).toContainElement(screen.getByText('Add ₹130'));
  });

  it('Android: lifts the form and its footer above the keyboard, instead of padding the content', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const listeners: Record<string, (event: KeyboardEvent) => void> = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation((type, listener) => {
      listeners[type] = listener as (event: KeyboardEvent) => void;
      return {remove: jest.fn()} as unknown as ReturnType<typeof Keyboard.addListener>; // only remove() is called
    });
    const scroll = await showWithFooter();
    const lift = () => flat(screen.getByTestId('form-frame').props['style']).paddingBottom;
    expect(lift()).toBe(0);
    await act(() => listeners['keyboardDidShow']?.({endCoordinates: {height: 300}} as KeyboardEvent)); // only the height is read
    expect(lift()).toBe(300);
    expect(flat(scroll.props['contentContainerStyle']).paddingBottom).toBe(0);
    await act(() => listeners['keyboardDidHide']?.({} as KeyboardEvent)); // the event is not read
    expect(lift()).toBe(0);
  });
});

/**
 * F7, F5 (design audit 2026-12): a form can bring a block of itself into view (the category
 * chips, after the last text field or a missing category), a little above its top edge.
 */
describe('scrollTo', () => {
  afterEach(() => jest.restoreAllMocks());

  it('scrolls the content so the block starts just under the top', async () => {
    const handle = React.createRef<FormScrollHandle>();
    await render(
      <FormScroll ref={handle}>
        <Text>Amount</Text>
      </FormScroll>,
    );
    // The test renderer's ScrollView keeps one scrollTo mock for every instance: start it clean.
    const scrolled = jest.spyOn(ScrollView.prototype, 'scrollTo');
    scrolled.mockClear();
    // Only measureLayout is called on the block: it reports y 300 inside the content.
    const block = {current: {measureLayout: (_to: unknown, done: (x: number, y: number) => void) => done(0, 300)}};
    await act(() => handle.current?.scrollTo(block as unknown as Parameters<FormScrollHandle['scrollTo']>[0]));
    expect(scrolled).toHaveBeenCalledWith({y: 292, animated: true});
  });

  it('does nothing for a block not drawn', async () => {
    const handle = React.createRef<FormScrollHandle>();
    await render(
      <FormScroll ref={handle}>
        <Text>Amount</Text>
      </FormScroll>,
    );
    // The test renderer's ScrollView keeps one scrollTo mock for every instance: start it clean.
    const scrolled = jest.spyOn(ScrollView.prototype, 'scrollTo');
    scrolled.mockClear();
    await act(() => handle.current?.scrollTo({current: null}));
    expect(scrolled).not.toHaveBeenCalled();
  });
});

/**
 * F95a (manual-2026-12, I-013/I-023/I-060/I-062/I-079): on iOS a form with a pinned footer was
 * lifted twice, by the frame's KeyboardAvoidingView and by the ScrollView's own keyboard inset,
 * so it opened scrolled under the header and left the focused field and its error behind the
 * footer. F05 (A-003): on Android at text size 2.0 the error that appears under a field while
 * typing stayed under Continue. Jest has no layout: these pin the contract; the device cases
 * (ADD-025, REC-003, ONB-029) prove it.
 */
describe('the focused field with a pinned footer', () => {
  const listeners: Record<string, (event: KeyboardEvent) => void> = {};
  const showFocused = async (os: 'ios' | 'android', fontScale = 1) => {
    jest.replaceProperty(Platform, 'OS', os);
    Object.assign(mockWindow, {width: 360, height: 800, fontScale});
    jest.spyOn(Keyboard, 'addListener').mockImplementation((type, listener) => {
      listeners[type] = listener as (event: KeyboardEvent) => void;
      return {remove: jest.fn()} as unknown as ReturnType<typeof Keyboard.addListener>; // only remove() is called
    });
    // The reveal waits a frame for the lift to be laid out: run it at once.
    jest.spyOn(global, 'requestAnimationFrame').mockImplementation(frame => {
      frame(0);
      return 0;
    });
    // The focused field sits at y 600, 48 tall, in a 640 tall form.
    const field = {
      measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) =>
        done(0, 600, 328, 48),
    };
    jest
      .spyOn(TextInput.State, 'currentlyFocusedInput')
      .mockReturnValue(field as unknown as ReturnType<typeof TextInput.State.currentlyFocusedInput>); // only measureLayout is called
    await render(
      <FormScroll footer={<Text>Continue</Text>}>
        <Text>Name</Text>
      </FormScroll>,
    );
    const [scroll] = screen.container.queryAll(node => node.type === 'RCTScrollView');
    if (!scroll) {
      throw new Error('no ScrollView');
    }
    await fireEvent.layout(scroll, {height: 640, width: 360});
    const scrolled = jest.spyOn(ScrollView.prototype, 'scrollTo');
    scrolled.mockClear();
    return {scroll, scrolled};
  };
  afterEach(() => {
    jest.restoreAllMocks();
    mockWindow.fontScale = 1;
  });

  it('on iOS lifts the frame once and keeps the focused field above the footer', async () => {
    const {scroll, scrolled} = await showFocused('ios');
    expect(scroll.props['automaticallyAdjustKeyboardInsets']).toBe(false);
    await act(() => listeners['keyboardDidShow']?.({endCoordinates: {height: 300}} as KeyboardEvent)); // only the height is read
    // 600 + 48 + the room under the field, less the 640 the lifted frame shows.
    expect(scrolled).toHaveBeenCalledWith({y: 600 + 48 + 60 - 640, animated: true});
  });

  it('reveals the field again when an error appears under it while the keyboard is up', async () => {
    const {scroll, scrolled} = await showFocused('android');
    await act(() => listeners['keyboardDidShow']?.({endCoordinates: {height: 300}} as KeyboardEvent)); // only the height is read
    scrolled.mockClear();
    await fireEvent(scroll, 'contentSizeChange', 360, 760);
    expect(scrolled).toHaveBeenCalled();
  });

  it('keeps room for an error line that grows with the text size', async () => {
    const {scrolled} = await showFocused('android', 2);
    await act(() => listeners['keyboardDidShow']?.({endCoordinates: {height: 300}} as KeyboardEvent)); // only the height is read
    expect(scrolled).toHaveBeenCalledWith({y: 600 + 48 + 60 * 2 - 640, animated: true});
  });
});

/**
 * S-012 (run 2026-12-25, iPhone 17 simulator): on the restore screen "Open backup" sits in the
 * body, under the Passphrase field, and a disabled Continue is the pinned footer. With a wrong
 * passphrase's two-line error under the field, the room kept under a focused field (60) ended
 * above the button: the keyboard came up, nothing scrolled, and Continue covered all but a strip
 * of "Open backup". A form can now name a block that stays in sight with the focused field.
 * The numbers are the screenshot's (evidence/sim/S-012.png, in points). Jest has no layout:
 * this pins what is asked of the scroll; BAK-026 on the devices proves where it lands.
 */
describe('a block kept in sight with the focused field (S-012)', () => {
  const listeners: Record<string, (event: KeyboardEvent) => void> = {};
  type Box = {y: number; h: number};
  // Read at each measure: a block moves when a line appears above it.
  const measured = (box: Box) => ({
    measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) =>
      done(0, box.y, 328, box.h),
  });
  /** The Passphrase field at y 354, 46 tall; the keyboard is down and the form is 700 tall. */
  const showLocked = async (os: 'ios' | 'android', block: Box | null | undefined, fontScale = 1) => {
    jest.replaceProperty(Platform, 'OS', os);
    Object.assign(mockWindow, {width: 402, height: 874, fontScale});
    jest.spyOn(Keyboard, 'addListener').mockImplementation((type, listener) => {
      listeners[type] = listener as (event: KeyboardEvent) => void;
      return {remove: jest.fn()} as unknown as ReturnType<typeof Keyboard.addListener>; // only remove() is called
    });
    // The reveal waits a frame for the lift to be laid out: run it at once.
    jest.spyOn(global, 'requestAnimationFrame').mockImplementation(frame => {
      frame(0);
      return 0;
    });
    const focused = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined);
    // Only measureLayout is called on the block; null is a block not drawn (no locked file waits).
    const keepInSight = block === undefined ? undefined : {current: block === null ? null : measured(block)};
    await render(
      <FormScroll
        footer={<Text>Continue</Text>}
        keepInSight={keepInSight as unknown as React.ComponentProps<typeof FormScroll>['keepInSight']}>
        <Text>Passphrase</Text>
      </FormScroll>,
    );
    const [scroll] = screen.container.queryAll(node => node.type === 'RCTScrollView');
    if (!scroll) {
      throw new Error('no ScrollView');
    }
    await fireEvent.layout(scroll, {height: 700, width: 402});
    const scrolled = jest.spyOn(ScrollView.prototype, 'scrollTo');
    scrolled.mockClear();
    const focus = () =>
      focused.mockReturnValue(
        measured({y: 354, h: 46}) as unknown as ReturnType<typeof TextInput.State.currentlyFocusedInput>, // only measureLayout is called
      );
    const keyboardShown = () =>
      act(() => listeners['keyboardDidShow']?.({endCoordinates: {height: 336}} as KeyboardEvent)); // only the height is read
    return {scroll, scrolled, focus, keyboardShown};
  };
  afterEach(() => {
    jest.restoreAllMocks();
    mockWindow.fontScale = 1;
  });

  // "Open backup" under the two-line error: its row starts at 458 and is 48 tall.
  const OPEN_BACKUP = {y: 458, h: 48};

  it('the real order: error shown, field tapped, the frame shrinks, then the keyboard reports', async () => {
    const {scroll, scrolled, focus, keyboardShown} = await showLocked('ios', OPEN_BACKUP);
    // The error line grows the content while the keyboard is down: nothing is asked yet.
    await fireEvent(scroll, 'contentSizeChange', 402, 700);
    expect(scrolled).not.toHaveBeenCalled();
    focus();
    // iOS lifts the frame as the keyboard rises; the scroll is left 480 tall above Continue.
    await fireEvent.layout(scroll, {height: 480, width: 402});
    await keyboardShown();
    // The field's own rule (354 + 46 + 60 = 460) fits in 480 and asked for nothing: the bug.
    // The button's foot (458 + 48) and 8 under it, less the 480 in sight.
    expect(scrolled).toHaveBeenLastCalledWith({y: 458 + 48 + 8 - 480, animated: true});
  });

  it('the other order: the keyboard reports first, and the frame shrinks after', async () => {
    const {scroll, scrolled, focus, keyboardShown} = await showLocked('android', OPEN_BACKUP);
    focus();
    await keyboardShown();
    // Against the old 700 everything fits: a scroll asked now would be lost, and none is.
    expect(scrolled).not.toHaveBeenCalled();
    await fireEvent.layout(scroll, {height: 364, width: 402});
    expect(scrolled).toHaveBeenLastCalledWith({y: 458 + 48 + 8 - 364, animated: true});
  });

  it('an error that arrives with the keyboard up moves the button, and the scroll follows it', async () => {
    const block = {y: 416, h: 48};
    const {scroll, scrolled, focus, keyboardShown} = await showLocked('ios', block);
    focus();
    await fireEvent.layout(scroll, {height: 480, width: 402});
    await keyboardShown();
    expect(scrolled).not.toHaveBeenCalled();
    // The same object is measured again: the two-line error pushed the row down by 42.
    block.y = 458;
    await fireEvent(scroll, 'contentSizeChange', 402, 742);
    expect(scrolled).toHaveBeenLastCalledWith({y: 34, animated: true});
  });

  it('when both cannot fit, the button wins and the field is not pulled back over it', async () => {
    // A small phone at the largest text: the row ends 700 down, and only 300 is left above the footer.
    const {scroll, scrolled, focus, keyboardShown} = await showLocked('ios', {y: 560, h: 140}, 3);
    focus();
    await fireEvent.layout(scroll, {height: 300, width: 402});
    await keyboardShown();
    // The whole row above the footer, though the field's top (354) leaves the top edge.
    expect(scrolled).toHaveBeenLastCalledWith({y: 560 + 140 + 8 - 300, animated: true});
    // The scroll lands there; a later trigger must not bring the field's top back and cover the row.
    await fireEvent.scroll(scroll, {nativeEvent: {contentOffset: {y: 408}}});
    scrolled.mockClear();
    await fireEvent(scroll, 'contentSizeChange', 402, 900);
    expect(scrolled).not.toHaveBeenCalled();
  });

  it('scrolled past a field that fits with its button, the field is brought back as before', async () => {
    const {scroll, scrolled, focus, keyboardShown} = await showLocked('ios', OPEN_BACKUP);
    focus();
    await fireEvent.layout(scroll, {height: 480, width: 402});
    await fireEvent.scroll(scroll, {nativeEvent: {contentOffset: {y: 400}}});
    await keyboardShown();
    expect(scrolled).toHaveBeenLastCalledWith({y: 354 - 8, animated: true});
  });

  it.each([
    ['no block named', undefined],
    ['a block not drawn', null],
  ])('%s: the field alone decides, as before', async (_name, block) => {
    const {scroll, scrolled, focus, keyboardShown} = await showLocked('ios', block);
    focus();
    await fireEvent.layout(scroll, {height: 480, width: 402});
    await keyboardShown();
    expect(scrolled).not.toHaveBeenCalled();
    await fireEvent.layout(scroll, {height: 440, width: 402});
    expect(scrolled).toHaveBeenLastCalledWith({y: 354 + 46 + 60 - 440, animated: true});
  });
});
