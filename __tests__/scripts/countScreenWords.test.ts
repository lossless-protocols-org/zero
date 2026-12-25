/**
 * The word counter for captures (design audit 2026-12, Phase 7, P5 §6.1):
 * words are tokens with a letter, each string once, labels count only what
 * they add, the tab bar and system bars are left out, and each capture is
 * judged on its class's budget by file name. Fixtures are made up, tiny
 * uiautomator dumps written here, never device captures.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

const SCRIPT = fromRoot('scripts', 'count-screen-words.mjs');

interface FakeNode {
  text?: string;
  desc?: string;
  bounds?: string;
  clickable?: boolean;
  pkg?: string;
}

const APP = 'com.example.fake';
const node = ({text = '', desc = '', bounds = '[0,100][1080,200]', clickable = false, pkg = APP}: FakeNode): string =>
  `<node index="0" text="${text}" resource-id="" class="android.widget.TextView" package="${pkg}" content-desc="${desc}" clickable="${clickable}" bounds="${bounds}" />`;

/** Five equal tab buttons along the bottom of a 1080×2400 screen. */
const TAB_BAR = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'].map((name, index) =>
  node({desc: name, clickable: true, bounds: `[${index * 216},2138][${(index + 1) * 216},2280]`}),
);

const dump = (...nodes: string[]): string =>
  `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">${[
    node({bounds: '[0,0][1080,2400]'}),
    ...nodes,
  ].join('')}</hierarchy>`;

const words = (count: number, stem = 'word'): string =>
  Array.from({length: count}, (_, index) => `${stem}${String.fromCharCode(97 + (index % 26))}${index}`).join(' ');

const run = (files: Record<string, string>, ...flags: string[]): {status: number | null; lines: string[]} => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'screen-words-'));
  for (const [name, xml] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), xml);
  }
  const result = spawnSync('node', [SCRIPT, ...flags, dir], {encoding: 'utf8'});
  fs.rmSync(dir, {recursive: true, force: true});
  return {
    status: result.status,
    lines: result.stdout
      .trim()
      .split('\n')
      .map(line => line.replace(`${dir}${path.sep}`, '')),
  };
};

it('counts words, not figures, each string once, and leaves out the tab bar and system bars', () => {
  const {status, lines} = run(
    {
      '10-home.xml': dump(
        node({text: 'Spent this month'}),
        node({text: '₹1,200'}),
        node({text: '−₹500 · 12%'}),
        node({text: 'Spent this month'}), // the same string again
        node({text: 'Hidden words here', bounds: '[0,0][0,0]'}), // no area: not on screen
        node({text: 'Battery charging', pkg: 'com.android.systemui'}),
        ...TAB_BAR,
      ),
    },
    '--all',
  );
  expect(status).toBe(0);
  expect(lines).toEqual(['10-home.xml\t3\t35', 'count-screen-words: 0 over budget of 1 judged']);
});

it('a spoken label counts only what it adds to the strings already on screen', () => {
  const {lines} = run(
    {
      '10-home.xml': dump(
        node({text: 'Zorbaflix'}),
        node({text: '₹199'}),
        node({desc: 'Zorbaflix, ₹199'}), // repeats both: adds nothing
        node({desc: 'Zorbaflix, tomorrow, ₹199'}), // adds one word
      ),
    },
    '--all',
  );
  expect(lines[0]).toBe('10-home.xml\t2\t35');
});

it('judges tab roots on 35, forms on 20 and sheets on 30, by file name, and fails when one is over', () => {
  const {status, lines} = run({
    '10-home.xml': dump(node({text: words(36)}), ...TAB_BAR),
    '11-money.xml': dump(node({text: words(35)}), ...TAB_BAR),
    '17-add-spent.xml': dump(node({text: words(21)})),
    '18-edit-person.xml': dump(node({text: words(20)})),
    '20-budget-sheet.xml': dump(node({text: words(31)})),
    '21-home-month-picker.xml': dump(node({text: words(30)})),
    '30-net-worth.xml': dump(node({text: words(99)})), // a detail screen: no budget
  });
  expect(status).toBe(1);
  expect(lines).toEqual([
    '10-home.xml\t36\t35',
    '17-add-spent.xml\t21\t20',
    '20-budget-sheet.xml\t31\t30',
    'count-screen-words: 3 over budget of 6 judged',
  ]);
});

it('the tab bar is found by its shape, so its labels never count', () => {
  const {lines} = run({'10-home.xml': dump(node({text: words(35)}), ...TAB_BAR)}, '--all');
  expect(lines[0]).toBe('10-home.xml\t35\t35');
});
