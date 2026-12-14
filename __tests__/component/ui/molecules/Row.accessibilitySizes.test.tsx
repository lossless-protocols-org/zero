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
