/**
 * E-11 (W8 iOS final pass, AX5, cases A11Y-009, CAT-030, REP-049): at the largest text size a
 * word wider than its line was broken inside itself ("Transport|ation", "Restore purchase|s",
 * "Personalisati|on", "conditio|ns"). No layout can hold "Personalisation" (15 characters of a
 * 0.6 em face at 15 × 3.1) on a 402 pt phone, so a text that is laid out narrower than its
 * longest word stops growing at the size where that word fits. Jest has no layout engine: the
 * width comes from a layout event, as the platform sends it.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {PrimaryText} from '../../../../src/ui/atoms/PrimaryText';
import {fitMultiplier, longestWordLength, plainText} from '../../../../src/ui/wordFit';
import {renderWithTheme} from '../../../harness/render';

const mockWindow = {width: 402, height: 874, scale: 3, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
beforeEach(() => {
  mockWindow.fontScale = 1;
});

const layout = async (text: string, width: number) => {
  await fireEvent(screen.getByText(text), 'layout', {nativeEvent: {layout: {x: 0, y: 0, width, height: 100}}});
};

describe('the longest word', () => {
  it('counts the characters between spaces, and after a hyphen or a slash', () => {
    expect(longestWordLength('Restore purchases')).toBe(9);
    expect(longestWordLength('Terms and conditions')).toBe(10);
    expect(longestWordLength('well-known')).toBe(5);
    expect(longestWordLength('Food/Transportation')).toBe(14);
  });

  it('does not count a script written without spaces as one word', () => {
    expect(longestWordLength('交通费用和其他费用')).toBe(0);
    expect(longestWordLength('ค่าเดินทาง Bus')).toBe(3);
  });

  // Final review M2: zero's face has no Cyrillic, Greek, Arabic, Hebrew, Devanagari or ₹. Those
  // letters come from narrower fallback faces, so 0.6 em overstated them and shrank the text to 1×.
  it('measures only words the app face draws itself', () => {
    expect(longestWordLength('Электричество')).toBe(0);
    expect(longestWordLength('كهرباء')).toBe(0);
    expect(longestWordLength('₹1,20,000 Électricité')).toBe(11);
  });

  it('reads strings and numbers only', () => {
    expect(plainText(['Due ', 3, ' days'])).toBe('Due 3 days');
    expect(plainText(<PrimaryText>nested</PrimaryText>)).toBeNull();
  });

  it('fits a word to a width, never under the set size', () => {
    // 15 × 0.6 × 15 = 135 at 1×: 300 holds it at 2.22×.
    expect(fitMultiplier(15, 15, 300)).toBe(2.22);
    expect(fitMultiplier(15, 15, 100)).toBe(1);
  });
});

it('stops growing where its longest word fits the width it was laid out in', async () => {
  mockWindow.fontScale = 3.1;
  await renderWithTheme(<PrimaryText token="body">Personalisation</PrimaryText>);
  // Unmeasured, it takes the user's size.
  expect(screen.getByText('Personalisation').props['maxFontSizeMultiplier']).toBeUndefined();
  // 15 characters at 15 × 3.1 is 418 wide; the line is 370.
  await layout('Personalisation', 370);
  // 370 / (15 × 0.6 × 15) = 2.74.
  expect(screen.getByText('Personalisation').props['maxFontSizeMultiplier']).toBe(2.74);
});

it('a row title beside a tile and a chevron fits its own narrower line', async () => {
  mockWindow.fontScale = 3.1;
  await renderWithTheme(
    <PrimaryText token="body" weight="medium">
      Restore purchases
    </PrimaryText>,
  );
  await layout('Restore purchases', 260);
  // 260 / (9 × 0.6 × 15) = 3.20 is past 3.1: "purchases" fits at the user's size; nothing changes.
  expect(screen.getByText('Restore purchases').props['maxFontSizeMultiplier']).toBeUndefined();
  await layout('Restore purchases', 230);
  // 230 / 81 = 2.83.
  expect(screen.getByText('Restore purchases').props['maxFontSizeMultiplier']).toBe(2.83);
});

it('keeps a lower cap of its own (a title stops at 1.3)', async () => {
  mockWindow.fontScale = 3.1;
  await renderWithTheme(<PrimaryText token="barTitle">Subscriptions</PrimaryText>);
  await layout('Subscriptions', 200);
  // 13 × 0.6 × 17 × 1.3 = 172 fits 200: the title cap stands.
  expect(screen.getByText('Subscriptions').props['maxFontSizeMultiplier']).toBe(1.3);
});

it('does not measure at the default text size, or a text cut to a line count', async () => {
  await renderWithTheme(<PrimaryText token="body">Transportation</PrimaryText>);
  expect(screen.getByText('Transportation').props['onLayout']).toBeUndefined();
  mockWindow.fontScale = 3.1;
  await renderWithTheme(
    <PrimaryText token="body" numberOfLines={1}>
      Subscriptions
    </PrimaryText>,
  );
  expect(screen.getByText('Subscriptions').props['onLayout']).toBeUndefined();
});

it('measures again from the full size when the text size changes', async () => {
  mockWindow.fontScale = 3.1;
  const view = await renderWithTheme(<PrimaryText token="body">Transportation</PrimaryText>);
  await layout('Transportation', 300);
  expect(screen.getByText('Transportation').props['maxFontSizeMultiplier']).toBe(2.38);
  mockWindow.fontScale = 2;
  // The mocked window does not announce the change, as the real one does: a new prop renders it again.
  await view.rerender(
    <PrimaryText token="body" weight="medium">
      Transportation
    </PrimaryText>,
  );
  expect(screen.getByText('Transportation').props['maxFontSizeMultiplier']).toBeUndefined();
});

// The three screens of the W8 report, through the components that drew the broken words.
describe('where the words broke', () => {
  it('a section heading ("Personalisati|on", Settings)', async () => {
    const {SectionHeader} = require('../../../../src/ui/molecules/SectionHeader');
    mockWindow.fontScale = 3.1;
    await renderWithTheme(<SectionHeader title="Personalisation" />);
    await layout('Personalisation', 370);
    // 370 / (15 × 0.6 × 13) = 3.16 is past 3.1: the meta heading fits at the user's size.
    expect(screen.getByText('Personalisation').props['maxFontSizeMultiplier']).toBeUndefined();
    await layout('Personalisation', 330);
    // 330 / 117 = 2.82.
    expect(screen.getByText('Personalisation').props['maxFontSizeMultiplier']).toBe(2.82);
  });

  it('a category name in the Reports list ("Transportat|ion")', async () => {
    const {PieChartLabels} = require('../../../../src/features/reports/components/PieChartLabels');
    const {renderInApp, themeColors} = require('../../../harness/render');
    mockWindow.fontScale = 3.1;
    const colors = await themeColors();
    await renderInApp(
      <PieChartLabels colors={colors} slices={[{key: 'c1', label: 'Transportation', value: 40, color: '#336699'}]} />,
    );
    await layout('Transportation', 300);
    // 300 / (14 × 0.6 × 13) = 2.74.
    expect(screen.getByText('Transportation').props['maxFontSizeMultiplier']).toBe(2.74);
  });
});
