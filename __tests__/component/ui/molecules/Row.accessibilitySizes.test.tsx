/**
 * E-11 (W8 iOS final pass, AX5): beside a 36 tile and a chevron a row's title had about two
 * thirds of the card, and its words broke inside themselves ("Restore purchase|s"). From 2×
 * (Android's largest, iOS's AX3 and up) the tile and what sits at the end (chevron, control)
 * share a line of their own above the words, so the title has the card's full width, as the
 * meter labels move below the bar. Under 2× the row keeps its one line.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {StyleSheet, Switch, type StyleProp, type ViewStyle} from 'react-native';
import {Row} from '../../../../src/ui/molecules/Row';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const mockWindow = {width: 402, height: 874, scale: 3, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
beforeEach(() => {
  mockWindow.fontScale = 1;
});

const flat = (style: unknown): ViewStyle => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

it('at 3.1× puts the tile and the chevron on a line above the title, which takes the full width', async () => {
  mockWindow.fontScale = 3.1;
  await renderWithTheme(<Row icon="settings" title="Restore purchases" onPress={() => undefined} />);
  const body = flat(screen.getByTestId('row-body').props['style']);
  expect(body.flexDirection).toBe('column');
  const lead = screen.getByTestId('row-lead');
  expect(screen.getByTestId('row-tile')).toBeTruthy();
  expect(lead).toContainElement(screen.getByTestId('row-tile'));
  expect(lead).toContainElement(screen.getByTestId('row-chevron'));
  expect(lead).not.toContainElement(screen.getByText('Restore purchases'));
});

it('at 2× (Android’s largest) does the same, a control at the end included', async () => {
  mockWindow.fontScale = 2;
  await renderWithTheme(<Row icon="settings" title="Personalisation" trailing={<Switch testID="switch" />} />);
  expect(flat(screen.getByTestId('row-body').props['style']).flexDirection).toBe('column');
  expect(screen.getByTestId('row-lead')).toContainElement(screen.getByTestId('switch'));
});

it('under 2× keeps the tile, the words and the chevron on one line', async () => {
  mockWindow.fontScale = 1.5;
  await renderWithTheme(<Row icon="settings" title="Restore purchases" onPress={() => undefined} />);
  expect(flat(screen.getByTestId('row-body').props['style']).flexDirection).toBe('row');
  expect(screen.queryByTestId('row-lead')).toBeNull();
});

it('a row with nothing beside its words has no lead line', async () => {
  mockWindow.fontScale = 3.1;
  await renderWithTheme(<Row title="Plain" />);
  expect(screen.queryByTestId('row-lead')).toBeNull();
});

/**
 * E-11 (W11 Android, Coming up at 2×): a "Needs you" tag beside the title squeezed it until
 * "Electricity bill" broke as "Electr / icity / bill". Stacked, the tag goes under the title.
 */
it('at 2× puts a tag beside the title under it instead, so the title has the full width', async () => {
  mockWindow.fontScale = 2;
  await renderWithTheme(<Row icon="zap" title="Electricity bill" titleAccessory={<Switch testID="tag" />} />);
  const line = flat(screen.getByTestId('row-title-line').props['style']);
  expect(line.flexDirection).toBe('column');
  expect(line.alignItems).toBe('flex-start');
});

it('under 2× keeps a tag beside the title', async () => {
  mockWindow.fontScale = 1;
  await renderWithTheme(<Row icon="zap" title="Electricity bill" titleAccessory={<Switch testID="tag" />} />);
  expect(flat(screen.getByTestId('row-title-line').props['style']).flexDirection).toBe('row');
});

/**
 * S-010 (25 Dec run, BAK-016, BAK-019; iPhone): on Automatic backup, after the text size went from
 * the largest back to the default with the screen open, the Folder row's "Change" was cut to "Cha"
 * and its arrow was off the card. The words' box was kept from the stacked layout, and Yoga keeps a
 * kept box's old flex basis (there its height, about 270 pt) once it becomes the row's `flex: 1`
 * child: it cannot shrink, so what sits at the end is pushed out. The words are made anew when the
 * row changes between its two layouts.
 */
it('makes the words anew when the row goes from stacked back to one line', async () => {
  mockWindow.fontScale = 3.1;
  const row = (onPress: () => void) => (
    <Row icon="folder-open" title="Folder" subtitle="On My iPhone · sim2bak3" value="Change" onPress={onPress} />
  );
  const view = await renderWithTheme(row(() => undefined));
  const stackedWords = screen.getByTestId('row-title-line').parent;

  mockWindow.fontScale = 1;
  await view.rerender(row(() => undefined));

  expect(flat(screen.getByTestId('row-body').props['style']).flexDirection).toBe('row');
  expect(screen.getByTestId('row-title-line').parent).not.toBe(stackedWords);
  // What sits at the end is still there, after the words.
  expect(screen.getByTestId('row-value-end')).toBeTruthy();
  expect(screen.getByTestId('row-chevron')).toBeTruthy();
});

it('keeps the words while the row stays in one layout', async () => {
  const row = (subtitle: string) => <Row icon="folder-open" title="Folder" subtitle={subtitle} value="Change" />;
  const view = await renderWithTheme(row('On My iPhone · a'));
  const words = screen.getByTestId('row-title-line').parent;
  await view.rerender(row('On My iPhone · b'));
  expect(screen.getByTestId('row-title-line').parent).toBe(words);
});
