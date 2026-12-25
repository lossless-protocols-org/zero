/**
 * Launch item A-02, review finding 7: the v6 backup reader is closed word for word, not only field
 * for field. v6FormatFrozen.test.ts compares the fields and their types; a bound inside a field (a
 * regular expression, the most days a reminder may be set ahead, the highest rule index, a text
 * limit) is in neither. Here the code of today's reader files is compared with the frozen 3.0.0
 * copies, statement by statement, with comments and imports left out. The values the frozen copy
 * imports are pinned in frozen/v3.0.0/pinned.ts and held to today's by v6FormatFrozen.test.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.join(__dirname, '..', '..');
const TODAY = path.join(ROOT, 'src', 'data', 'backup', 'export');
const FROZEN = path.join(__dirname, 'frozen', 'v3.0.0');
const CLOSED = 'the v6 format is closed: a change is format 7 with a new frozen copy';

/** The names a top-level statement declares (a `const` list, a function, a type, an interface). */
const declared = (statement: ts.Statement): string[] => {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.map(declaration => declaration.name.getText());
  }
  if (
    ts.isFunctionDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isInterfaceDeclaration(statement)
  ) {
    return statement.name ? [statement.name.text] : [];
  }
  return [];
};

/**
 * A file's code, one printed statement per entry: no comments, no imports, the compiler's own
 * spacing. `without` names declarations the frozen copy deliberately does not carry.
 */
const codeOf = (file: string, without: readonly string[] = []): string[] => {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const printer = ts.createPrinter({removeComments: true});
  return (
    source.statements
      .filter(statement => !ts.isImportDeclaration(statement))
      // A type passed on from another file (`export type {…} from`) is no code of this one.
      .filter(statement => !(ts.isExportDeclaration(statement) && statement.isTypeOnly))
      .filter(statement => !declared(statement).some(name => without.includes(name)))
      .map(statement => printer.printNode(ts.EmitHint.Unspecified, statement, source))
  );
};

/** Fails with the closed-format message and the first statement that differs. */
const expectSameCode = (name: string, without: readonly string[] = []): void => {
  const today = codeOf(path.join(TODAY, name), without);
  const frozen = codeOf(path.join(FROZEN, name));
  const at = today.findIndex((statement, index) => statement !== frozen[index]);
  if (at !== -1 || today.length !== frozen.length) {
    const where = at === -1 ? Math.min(today.length, frozen.length) : at;
    throw new Error(
      `${CLOSED}\nsrc/data/backup/export/${name} no longer reads as 3.0.0's does.\n` +
        `--- 3.0.0 (frozen):\n${frozen[where] ?? '(nothing)'}\n--- today:\n${today[where] ?? '(nothing)'}`,
    );
  }
  expect(today.length).toBeGreaterThan(0);
};

describe('the v6 reader is today what 3.0.0 shipped, statement for statement', () => {
  it('validate.ts: every schema, bound, regular expression and message', () => {
    expectSameCode('validate.ts');
    // The file is the real one: it holds the bounds the field list cannot see.
    const code = codeOf(path.join(TODAY, 'validate.ts')).join('\n');
    expect(code).toContain('MAX_RULE_INDEX');
    expect(code).toContain('remindDaysBefore');
    expect(code.length).toBeGreaterThan(5000);
  });

  it('format.ts: the version and the too-new check', () => {
    // ExportDraft is the type the app builds an export with; the frozen copy keeps the reader's values only.
    expectSameCode('format.ts', ['ExportDraft']);
    expect(codeOf(path.join(TODAY, 'format.ts')).join('\n')).toContain('CURRENT_EXPORT_VERSION = 6');
  });

  it('key.ts: the key check (the frozen copy has no key generator)', () => {
    expectSameCode('key.ts', ['generateUniqueKey']);
    expect(codeOf(path.join(FROZEN, 'key.ts')).join('\n')).toContain('isValidExportKey');
  });

  it('comments and imports are not code: a comment-only edit does not trip the guard, a bound does', () => {
    const print = (text: string): string => {
      const source = ts.createSourceFile('x.ts', text, ts.ScriptTarget.Latest, true);
      return ts
        .createPrinter({removeComments: true})
        .printNode(ts.EmitHint.Unspecified, source.statements[0] ?? source, source);
    };
    expect(print('/** old */ const a = z.number().max(30); // why')).toBe(print('const a = z.number().max(30);'));
    expect(print('const a = z.number().max(30);')).not.toBe(print('const a = z.number().max(31);'));
    expect(print('const r = /^\\d{4}-\\d{2}$/;')).not.toBe(print('const r = /^\\d{4}-\\d{1,2}$/;'));
  });
});
