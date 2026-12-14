/**
 * Ruling C7 (Wave 12 follow-up): with amounts hidden, VoiceOver never reads the mask. Every
 * iOS view that shows the month's figures speaks them through `spokenSummary` ("November
 * spending hidden" while hidden), and keeps the figure texts themselves out of VoiceOver.
 * SwiftUI accessibility cannot be read in the package's XCTest (no view host), so this pins
 * the source: each view below must label its figure with spokenSummary and hide the raw
 * today line, as SmallView and RectangularView already do as one element.
 */
import fs from 'node:fs';
import {fromRoot} from '../harness/paths';

/** The body of `struct <name>` up to the next top-level struct. */
const structBody = (file: string, name: string): string => {
  const source = fs.readFileSync(fromRoot(...file.split('/')), 'utf8');
  const start = source.search(new RegExp(`struct ${name}\\b[^{]*\\{`));
  if (start < 0) {
    throw new Error(`struct ${name} not found in ${file}`);
  }
  const rest = source.slice(start + 1);
  const next = rest.search(/\n(?:private |@available[^\n]*\n)?struct /);
  return next < 0 ? rest : rest.slice(0, next);
};

const WIDGET = 'ios/ZeroWidget/ThisMonthView.swift';
const CARDS = 'ios/ZeroShared/ZeroCards.swift';

it.each(['MediumView', 'LargeView'])('%s speaks its figures as the summary, never the raw figure', name => {
  const body = structBody(WIDGET, name);
  expect(body).toMatch(/Figure\(text: s\.spentMonth[^)]*\)\s*\.accessibilityLabel\(s\.spokenSummary\)/);
  expect(body).toMatch(/TodayLine\(s: s\)\s*\.accessibilityHidden\(true\)/);
});

it.each(['SmallView', 'RectangularView'])('%s still speaks the summary for the whole figure block', name => {
  expect(structBody(WIDGET, name)).toContain('.accessibilityLabel(s.spokenSummary)');
});

it('the Siri card speaks the summary for its month and figures, and the money-in line as spoken', () => {
  const body = structBody(CARDS, 'SpendingCard');
  expect(body).toMatch(/Text\(s\.spentMonth\)[\s\S]*?\.accessibilityLabel\(s\.spokenSummary\)/);
  expect(body).toMatch(/Text\(s\.monthLabel\)[^\n]*\.accessibilityHidden\(true\)/);
  expect(body).toMatch(
    /Text\(s\.spentToday\)[\s\S]*?\}\s*\n?\s*\.font\(\.subheadline\)\s*\.accessibilityHidden\(true\)/,
  );
  expect(body).toContain('.accessibilityLabel(s.spokenIncome ?? income)');
});
