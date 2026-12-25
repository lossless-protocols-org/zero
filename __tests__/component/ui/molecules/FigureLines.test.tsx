/**
 * A label and its figure (boards a-account, a-networth). Design audit
 * 2026-12, A20: the line had a fixed 26 height, so at large text the label
 * was cut. It now grows: the label wraps, and the figure never shrinks.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type TextStyle} from 'react-native';
import {FigureLine} from '../../../../src/ui/molecules/FigureLines';
import {renderWithTheme} from '../../../harness/render';

const flat = (style: unknown): TextStyle => StyleSheet.flatten(style as StyleProp<TextStyle>) ?? {}; // a host style prop

it('grows with its text: no fixed height, the label wraps and the figure keeps its width', async () => {
  await renderWithTheme(<FigureLine label="Moves in less moves out" figure="−₹1,000" />);
  const line = screen.getByLabelText('Moves in less moves out, −₹1,000');
  expect(flat(line.props['style']).height).toBeUndefined();
  expect(flat(line.props['style']).minHeight).toBe(26);
  expect(flat(screen.getByText('Moves in less moves out').props['style']).flexShrink).toBe(1);
  expect(flat(screen.getByText('−₹1,000').props['style']).flexShrink).toBe(0);
});
