/**
 * One choice in a list of them (design audit 2026-12, X12). The Theme, Week
 * start and Language sheets each drew their own row with a radio ring in
 * `positive`. RadioRow is a Row with a fixed trailing radio: a radio to screen
 * readers with its checked state, the whole row the target, the chosen ring
 * filled in ink (the one selected pair).
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {RadioRow} from '../../../../src/ui/molecules/RadioRow';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const flat = (style: unknown): ViewStyle => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

it('is a radio with its checked state, and a press anywhere on the row picks it', async () => {
  const onSelect = jest.fn();
  await renderWithTheme(<RadioRow title="Dark" selected={false} onSelect={onSelect} />);
  const row = screen.getByRole('radio', {name: 'Dark'});
  expect(row.props['accessibilityState']).toEqual(expect.objectContaining({checked: false}));
  await fireEvent.press(row);
  expect(onSelect).toHaveBeenCalledTimes(1);
});

it('fills the chosen ring in ink and keeps the mark out of the reading order', async () => {
  const colors = await themeColors();
  await renderWithTheme(<RadioRow title="System" selected onSelect={jest.fn()} />);
  expect(screen.getByRole('radio', {name: 'System'}).props['accessibilityState']).toEqual(
    expect.objectContaining({checked: true}),
  );
  const ring = screen.getByTestId('radio-on', {includeHiddenElements: true});
  expect(flat(ring.props['style']).borderColor).toBe(colors.primaryText);
  expect(screen.queryByTestId('radio-on')).toBeNull();
});

it('draws the unchosen ring quiet, with no chevron', async () => {
  const colors = await themeColors();
  await renderWithTheme(<RadioRow title="Light" selected={false} onSelect={jest.fn()} />);
  const ring = screen.getByTestId('radio-off', {includeHiddenElements: true});
  expect(flat(ring.props['style']).borderColor).toBe(colors.secondaryText);
  expect(screen.queryByTestId('row-chevron', {includeHiddenElements: true})).toBeNull();
});
