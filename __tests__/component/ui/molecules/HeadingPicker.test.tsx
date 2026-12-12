/**
 * "List under" (boards a-add-account, a-add-owed). Design audit 2026-12, A16:
 * the "+ New" chip, once picked, is a solid ink chip like a chosen heading,
 * not a dashed outline around an ink fill.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {HeadingPicker} from '../../../../src/ui/molecules/HeadingPicker';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const flat = (style: unknown): ViewStyle => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

const HEADINGS = [
  {key: 'bank', label: 'Bank'},
  {key: 'cash', label: 'Cash'},
];

it('the New chip is dashed until picked, then solid with an ink border', async () => {
  const colors = await themeColors();
  await renderWithTheme(<HeadingPicker headings={HEADINGS} heading="Bank" onChange={jest.fn()} />);
  const chip = () => flat(screen.getByTestId('heading-new').props['style']);
  expect(chip().borderStyle).toBe('dashed');
  await fireEvent.press(screen.getByTestId('heading-new'));
  expect(chip()).toEqual(
    expect.objectContaining({
      borderStyle: 'solid',
      borderColor: colors.primaryText,
      backgroundColor: colors.primaryText,
    }),
  );
});

// F131b (I-085): a fixed 45 pt chip clipped its word at the largest text; a chip grows with it.
it('lets heading chips grow with the text (min height, not fixed)', async () => {
  await renderWithTheme(<HeadingPicker headings={HEADINGS} heading="Bank" onChange={jest.fn()} />);
  for (const chip of [screen.getByRole('radio', {name: 'Bank'}), screen.getByTestId('heading-new')]) {
    const style = flat(chip.props['style']);
    expect(style.height).toBeUndefined();
    expect(style.minHeight).toBeGreaterThanOrEqual(45);
  }
});

// F131 (A-071): "New" is set in the face and size of the heading chips beside it.
it('draws the New chip in the same face and size as the heading chips', async () => {
  await renderWithTheme(<HeadingPicker headings={HEADINGS} heading="Bank" onChange={jest.fn()} />);
  const textStyle = (label: string) => {
    const {fontFamily, fontSize, fontWeight, lineHeight} = StyleSheet.flatten(screen.getByText(label).props['style']);
    return {fontFamily, fontSize, fontWeight, lineHeight};
  };
  expect(textStyle('accounts.headingNew')).toEqual(textStyle('Cash'));
});

// ACCF-033 (manual-2026-12): the chosen "List under" chip showed the same flags as the others in the
// Android accessibility tree, while Held/Owed beside it reported checked. One choice of several: radios
// in a radio group, the chosen one (or "New" while typing) checked, as ChoiceChips and SegmentedControl.
it('says which heading is chosen: radios, the chosen one checked', async () => {
  await renderWithTheme(<HeadingPicker headings={HEADINGS} heading="Bank" onChange={jest.fn()} />);
  expect(screen.getByRole('radio', {name: 'Bank'}).props['accessibilityState']).toEqual({checked: true});
  expect(screen.getByRole('radio', {name: 'Cash'}).props['accessibilityState']).toEqual({checked: false});
  expect(screen.getByRole('radio', {name: 'accounts.headingNew'}).props['accessibilityState']).toEqual({
    checked: false,
  });
  expect(screen.getByLabelText('accounts.listUnder').props['accessibilityRole']).toBe('radiogroup');
});
