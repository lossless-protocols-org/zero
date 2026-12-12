/**
 * C8 (design audit 2026-12): the 28 category colours held pairs no one can
 * tell apart (#3D9090 / #409090 at an RGB distance of 3). The palette keeps
 * every pair more than 25 apart, which drops at least the five named in the
 * audit; the default categories and the suggestions use palette colours, and
 * a colour stored before (a dropped one) still renders (CategoryRow test).
 */
import allColors from '../../../../assets/jsons/categoryColors.json';
import defaultCategories from '../../../../assets/jsons/defaultCategories.json';
import {MORE_SUGGESTIONS} from '../../../../src/features/categories/moreSuggestions';
import {DEFAULTS} from '../../../../src/domain/sanitize';

const palette = Object.keys(allColors);
const rgb = (hex: string): [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];
const distance = (a: string, b: string): number => Math.hypot(...rgb(a).map((value, i) => value - (rgb(b)[i] ?? 0)));

it('drops the five near-duplicates the audit named', () => {
  for (const hex of ['#409090', '#C47030', '#4D85BB', '#CC5588', '#9E8420']) {
    expect(palette).not.toContain(hex);
  }
});

it('keeps every pair of colours more than 25 apart', () => {
  const close = palette.flatMap((a, i) =>
    palette.slice(i + 1).flatMap(b => (distance(a, b) <= 25 ? [`${a}/${b} ${distance(a, b).toFixed(1)}`] : [])),
  );
  expect(close).toEqual([]);
});

it('gives the defaults, the suggestions and a new category a palette colour', () => {
  const used = [
    ...defaultCategories.map(category => category.color),
    ...MORE_SUGGESTIONS.map(s => s.color),
    DEFAULTS.color,
  ];
  // A missing colour is reported too.
  expect(used.filter(hex => !palette.includes(hex ?? ''))).toEqual([]);
});
