/**
 * N-32: the rule for what a period title shows (the month name alone this
 * year when it is short, else "Nov 2025") was written twice, in PeriodTitle
 * and in useMonthView, and could drift. It now lives in one function both use.
 */
import fs from 'node:fs';
import {shownPeriodName} from '../../../src/ui/periodTitleText';
import {fromRoot} from '../../harness/paths';

it('shows the name alone this year when it is at most ten letters, else the short form', () => {
  expect(shownPeriodName({name: 'September', shortLabel: 'Sep 2026', isCurrentYear: true})).toBe('September');
  expect(shownPeriodName({name: 'September', shortLabel: 'Sep 2025', isCurrentYear: false})).toBe('Sep 2025');
  expect(shownPeriodName({name: 'сентябрь года', shortLabel: 'сент. 2026', isCurrentYear: true})).toBe('сент. 2026');
  expect(shownPeriodName({name: '0123456789', shortLabel: 'short', isCurrentYear: true})).toBe('0123456789');
});

it('is the only place the length limit is written', () => {
  for (const file of ['src/ui/molecules/PeriodTitle.tsx', 'src/ui/hooks/useMonthView.ts']) {
    const text = fs.readFileSync(fromRoot(file), 'utf8');
    expect(text).not.toMatch(/NAME_MAX\s*=/);
    expect(text).toContain('shownPeriodName');
  }
});
