/**
 * The screen gutter (design audit 2026-12, X15; B1 spec B): a fixed 16
 * (SPACE.lg) on both sides, no longer 4% of the window width, and never less
 * than a landscape inset. Without side padding there is no gutter.
 */
import React from 'react';
import {StyleSheet, Text} from 'react-native';
import {screen} from '@testing-library/react-native';
import {PrimaryView} from '../../../../src/ui/atoms/PrimaryView';
import {SPACE} from '../../../../src/ui/globalStyles';
import {renderWithTheme} from '../../../harness/render';

const paddingOf = () => {
  const box = screen.getByText('content').parent;
  return StyleSheet.flatten(box?.props['style']);
};

it('pads 16 on each side', async () => {
  await renderWithTheme(
    <PrimaryView>
      <Text>content</Text>
    </PrimaryView>,
  );
  expect(SPACE.lg).toBe(16);
  expect(paddingOf()).toMatchObject({paddingLeft: 16, paddingRight: 16});
});

it('has no gutter when side padding is off', async () => {
  await renderWithTheme(
    <PrimaryView useSidePadding={false}>
      <Text>content</Text>
    </PrimaryView>,
  );
  expect(paddingOf()).toMatchObject({paddingLeft: 0, paddingRight: 0});
});
