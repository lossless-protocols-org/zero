/**
 * E-11-RULE-019 (W8 iOS final pass, AX5, ax5-13-rule-form.png): on "New recurring entry" the
 * pinned footer ("Add a name." over a three-line "Add recurring entry") took over a third of the
 * screen. The form above it was left a strip, the Name field showed only its top edge at the
 * strip's foot (a "thin line"), and the rest of its frame sat under the footer. A footer that
 * tall is no longer pinned: it ends the form and scrolls with it, so every field gets the
 * screen. A footer of ordinary size stays pinned (FormScroll.test.tsx). Past a fifth of the window it scrolls; it is pinned again only under 15%, so the reason line
 * coming and going as the user types (275 and 222 pt at AX5) never moves the button.
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import {StyleSheet, Text, type StyleProp, type ViewStyle} from 'react-native';
import {FormScroll} from '../../../../src/ui/atoms/FormScroll';

const mockWindow = {width: 402, height: 874, scale: 3, fontScale: 3.1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const flat = (style: unknown) => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host View's style prop

const show = async () => {
  await render(
    <FormScroll footer={<Text>Add recurring entry</Text>}>
      <Text>Name</Text>
    </FormScroll>,
  );
  const scroll = () => {
    const [found] = screen.container.queryAll(node => node.type === 'RCTScrollView');
    if (!found) {
      throw new Error('no ScrollView');
    }
    return found;
  };
  await fireEvent.layout(scroll(), {height: 500, width: 402});
  return scroll;
};

it('a footer taller than a fifth of the window ends the form and scrolls with it', async () => {
  const scroll = await show();
  expect(scroll()).not.toContainElement(screen.getByText('Add recurring entry'));
  await fireEvent.layout(screen.getByTestId('form-footer'), {height: 300, width: 402});
  expect(scroll()).toContainElement(screen.getByText('Add recurring entry'));
  expect(scroll()).toContainElement(screen.getByText('Name'));
  // The form and its footer still fill the screen when they are short: the button stays at the foot.
  const content = flat(screen.getByText('Name').parent?.props['style']);
  expect(content.minHeight).toBe(200);
});

it('a footer of ordinary height stays pinned', async () => {
  const scroll = await show();
  // 170 is under a fifth of 874 (174.8).
  await fireEvent.layout(screen.getByTestId('form-footer'), {height: 170, width: 402});
  expect(scroll()).not.toContainElement(screen.getByText('Add recurring entry'));
});

it('the rule form at AX5: with and without its reason line, the footer stays in one place', async () => {
  const scroll = await show();
  await fireEvent.layout(screen.getByTestId('form-footer'), {height: 275, width: 402});
  expect(scroll()).toContainElement(screen.getByText('Add recurring entry'));
  await fireEvent.layout(screen.getByTestId('form-footer'), {height: 222, width: 402});
  expect(scroll()).toContainElement(screen.getByText('Add recurring entry'));
  // 150 is past 15% of 874 (131): still in the scroll.
  await fireEvent.layout(screen.getByTestId('form-footer'), {height: 150, width: 402});
  expect(scroll()).toContainElement(screen.getByText('Add recurring entry'));
});

it('pins it again when the footer comes back well under the line (a smaller text size)', async () => {
  const scroll = await show();
  await fireEvent.layout(screen.getByTestId('form-footer'), {height: 300, width: 402});
  expect(scroll()).toContainElement(screen.getByText('Add recurring entry'));
  await fireEvent.layout(screen.getByTestId('form-footer'), {height: 100, width: 402});
  expect(scroll()).not.toContainElement(screen.getByText('Add recurring entry'));
});
