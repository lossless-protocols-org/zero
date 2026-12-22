/**
 * The "add again" chip is one accessibility element, named inside the button (launch item D-03).
 *
 * Siri, Spotlight and the Shortcuts app draw the Add again card in their own
 * process. There a `Button(intent:)` whose label holds several elements is
 * reported at its place inside the card, not on the screen: VoiceOver's focus
 * and a tap on the element land above the drawn chip (iPhone 16 on 2026-12-14,
 * and the simulator on 2026-12-22, references/qa/launch-3.0/D-03/). The chip
 * whose label is a single element, named on the label itself, is reported
 * where it is drawn. Swift's own tests cannot see another process's
 * accessibility tree, so this keeps the shape of the source.
 */
import fs from 'node:fs';
import {fromRoot} from '../harness/paths';

const source = fs.readFileSync(fromRoot('ios', 'ZeroShared', 'ZeroCards.swift'), 'utf8');
const start = source.indexOf('struct AgainButton: View');
const button = source.slice(start, source.indexOf('\n}\n', start));
const labelEnd = button.indexOf('\n    }\n    .buttonStyle(.plain)');

describe('AgainButton accessibility', () => {
  it('is found in ZeroCards.swift with its label closure', () => {
    expect(start).toBeGreaterThan(-1);
    expect(labelEnd).toBeGreaterThan(-1);
  });

  it('makes the label one element and names it inside the button', () => {
    const label = button.slice(0, labelEnd);
    expect(label).toMatch(/\.accessibilityElement\(children: \.ignore\)\s*\n\s*\.accessibilityLabel\(/);
  });

  it('puts no accessibility label on the Button itself', () => {
    expect(button.slice(labelEnd)).not.toContain('.accessibilityLabel(');
  });
});
