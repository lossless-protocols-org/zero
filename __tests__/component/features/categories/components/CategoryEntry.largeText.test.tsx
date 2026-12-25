/**
 * E-11 (N-81): a default chip's name was held to 220 pt, so at the largest
 * text a long name split inside a word. The name takes the row's width.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {CategoryEntry} from '../../../../../src/features/categories/components/CategoryEntry';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

it('E-11 no default chip name is held to a fixed width', async () => {
  await renderInApp(<CategoryEntry kind="expense" />);
  const chips = screen.getAllByRole('button').filter(node => node.props['accessibilityState']?.selected === false);
  expect(chips.length).toBeGreaterThan(3);
  for (const chip of chips) {
    expect(StyleSheet.flatten(chip.props['style']).maxWidth).toBe('100%');
    const label = chip.props['accessibilityLabel'] as string; // every chip is labelled with its name
    const name = screen.getAllByText(label).find(node => node.props['accessibilityLabel'] === undefined);
    expect(name).toBeDefined();
    // Safe: asserted defined on the line above.
    expect(StyleSheet.flatten(name!.props['style']).maxWidth).toBeUndefined();
  }
});

/**
 * E-11 (W11 iOS, CATA-022 at AX5): the Icon and Colour tiles share one line, and "Icon" broke as
 * "Ico|n". From 2× (where rows stack) the two tiles stack too, each the form's full width.
 */
describe('the Icon and Colour tiles', () => {
  const mockWindow = {width: 402, height: 874, scale: 3, fontScale: 1};
  beforeEach(() => {
    mockWindow.fontScale = 1;
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockImplementation(() => mockWindow);
  });
  afterEach(() => jest.restoreAllMocks());

  it('stack from 2×', async () => {
    mockWindow.fontScale = 2;
    await renderInApp(<CategoryEntry kind="expense" />);
    expect(StyleSheet.flatten(screen.getByTestId('appearance-tiles').props['style']).flexDirection).toBe('column');
  });

  it('share one line under 2×', async () => {
    await renderInApp(<CategoryEntry kind="expense" />);
    expect(StyleSheet.flatten(screen.getByTestId('appearance-tiles').props['style']).flexDirection).toBe('row');
  });
});
