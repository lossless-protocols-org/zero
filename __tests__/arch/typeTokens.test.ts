/**
 * Text takes its size from the type scale (design audit 2026-12, D-A; X15,
 * P4-C1; B5 build spec §0): six steps through `token` on PrimaryText and
 * Amount, or `typeStyle(token)` where a PrimaryText cannot be used (a
 * TextInput, an SVG label). Size 10 is banned.
 *
 * Flagged, in src/ and App.tsx:
 * - any `size=` on `<PrimaryText>` or `<Amount>`, a number or worked out
 *   (`size={compact ? 13 : 14}`), unless its line or the line above carries an
 *   `// exception:` comment (the splash mark, the crash screen's face, avatar
 *   initials: display glyphs, not text). Amount's own pass-through is allowed;
 * - `size={10}` on anything;
 * - a `fontSize` style (`fontSize: 12`, `{fontSize}`) or SVG `fontSize=`
 *   outside the type module and PrimaryText, with the same escape;
 * - `gs.textNN`.
 *
 * KNOWN_OFFENDERS are the files not yet swept (generated when the guard was
 * written, Phase 2 slice A). It may only shrink: a listed file that is now
 * clean fails too, so take it off the list in the same change that sweeps it.
 * `src/ui/globalStyles.ts` stays listed until the `gs.textNN` utilities are
 * deleted (after the src/features sweep).
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import {fromRoot} from '../harness/paths';

const KNOWN_OFFENDERS: readonly string[] = [];

/** Where a `fontSize:` belongs: the scale itself and the atom that applies it. */
const TYPE_MODULES = new Set(['src/ui/typeScale.ts', 'src/ui/atoms/PrimaryText.tsx']);

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const sources = [...walk(fromRoot('src')), fromRoot('App.tsx')].filter(file => /\.tsx?$/.test(file));

const TOKENED = new Set(['PrimaryText', 'Amount']);

/** Amount hands its deprecated `size` straight to PrimaryText. */
const SIZE_PASS_THROUGH = 'src/ui/atoms/Amount.tsx';

const findingsIn = (file: string): string[] => {
  const relative = path.relative(fromRoot(), file);
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const findings: string[] = [];
  const lineOf = (node: ts.Node): number => source.getLineAndCharacterOfPosition(node.getStart()).line;
  const at = (node: ts.Node, what: string) => findings.push(`${relative}:${lineOf(node) + 1} ${what}`);
  const excepted = (node: ts.Node): boolean => {
    const line = lineOf(node);
    return [lines[line], lines[line - 1]].some(l => l?.includes('// exception:') === true);
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText();
      for (const attribute of node.attributes.properties) {
        if (!ts.isJsxAttribute(attribute)) {
          continue;
        }
        const name = attribute.name.getText();
        if (name === 'size' && attribute.getText() === 'size={10}') {
          at(attribute, `size={10} on <${tag}>`);
        } else if (name === 'size' && TOKENED.has(tag) && relative !== SIZE_PASS_THROUGH && !excepted(attribute)) {
          at(attribute, `${attribute.getText()} on <${tag}>`);
        } else if (name === 'fontSize' && !TYPE_MODULES.has(relative) && !excepted(attribute)) {
          at(attribute, `raw ${attribute.getText()} on <${tag}>`);
        }
      }
    }
    if (
      (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) &&
      node.name.getText() === 'fontSize' &&
      !TYPE_MODULES.has(relative) &&
      !excepted(node)
    ) {
      at(node, `raw ${node.getText()}`);
    }
    if (ts.isPropertyAccessExpression(node) && node.expression.getText() === 'gs' && /^text\d+$/.test(node.name.text)) {
      at(node, `gs.${node.name.text}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return findings;
};

const findings = sources.flatMap(findingsIn);
const offending = [...new Set(findings.map(finding => finding.split(':')[0] ?? ''))].sort();

it('scans the app’s source', () => {
  expect(sources.length).toBeGreaterThan(200);
});

it('no file outside the list sizes text by hand', () => {
  const listed = new Set(KNOWN_OFFENDERS);
  expect(findings.filter(finding => !listed.has(finding.split(':')[0] ?? ''))).toEqual([]);
});

it('every listed file still needs sweeping (the list only shrinks)', () => {
  expect(KNOWN_OFFENDERS.filter(file => !offending.includes(file))).toEqual([]);
});

it('the list is sorted and has no repeats', () => {
  expect([...new Set(KNOWN_OFFENDERS)].sort()).toEqual(KNOWN_OFFENDERS);
});
