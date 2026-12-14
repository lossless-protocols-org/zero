/**
 * Backup format v6 is CLOSED (launch item A-02, 2026-12-12). The envelope a 3.0.0 phone writes and
 * reads (the JSON file, and the content of a `.zbak`) may not gain, lose or rename a field: 3.0.0's
 * reader is a plain `z.object`, so it would drop a field a later release added to v6 without a
 * word, and the data would be gone when the file was restored there. A change to the shape is
 * format 7, which 3.0.0 refuses with its "newer version" message.
 *
 * Held three ways, against 3.0.0's own reader frozen in frozen/v3.0.0 (never edit it):
 * 1. the list of every field, frozen/v3.0.0/fields.json, must equal the frozen reader's and today's;
 * 2. a hand-written file carrying every field (frozen/v3.0.0/full-v6-file.json) must come through
 *    both readers whole: a field today's reader no longer knows would be missing;
 * 3. a file today's export writes from a database that uses every field must come through the
 *    frozen reader whole: a field today's writer adds would be missing.
 */
import fs from 'node:fs';
import path from 'node:path';
import {database} from '../../src/data/database/database';
import {defaultAccountId} from '../../src/data/database/defaultAccount';
import {defaultIncomeCategoryId} from '../../src/data/database/defaultIncomeCategory';
import {CURRENT_EXPORT_VERSION, isEnvelopeTooNew} from '../../src/data/backup/export/format';
import {generateUniqueKey, isValidExportKey} from '../../src/data/backup/export/key';
import {exportEnvelopeSchema, validateExportEnvelope} from '../../src/data/backup/export/validate';
import {getAllData} from '../../src/data/services/getService';
import {createAccount} from '../../src/data/services/accountService';
import {setMonthStartDay} from '../../src/data/services/userService';
import {createRefund} from '../../src/data/services/refundService';
import {createRule, materialiseDue} from '../../src/data/services/recurringService';
import {createTransfer} from '../../src/data/services/transferService';
import {createCheckpoint} from '../../src/data/services/checkpointService';
import {settlePerson} from '../../src/data/services/settleService';
import {normalizeDebtType} from '../../src/domain/debtType';
import {MAX_AMOUNT, MAX_TEXT} from '../../src/domain/limits';
import {toMoneyUnits} from '../../src/domain/money';
import {isCalendarDay} from '../../src/domain/dates';
import {MAX_MONTH_START_DAY} from '../../src/domain/period';
import {CADENCES, MAX_INTERVAL, RULE_TARGETS} from '../../src/domain/recurrence';
import * as services from '../harness/services';
import {seedIncomeCategory} from '../harness/incomeCategories';
import {exportEnvelopeSchema as frozenSchema, validateExportEnvelope as validate300} from './frozen/v3.0.0/validate';
import {isValidExportKey as isValidKey300} from './frozen/v3.0.0/key';
import {CURRENT_EXPORT_VERSION as VERSION_300, isEnvelopeTooNew as isTooNew300} from './frozen/v3.0.0/format';
import * as pinned from './frozen/v3.0.0/pinned';

const FROZEN = path.join(__dirname, 'frozen', 'v3.0.0');
const readJson = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(FROZEN, name), 'utf8'));

/** The slice of a zod 4 schema this walk reads (its public `def`). */
interface Node {
  def: {
    type: string;
    shape?: Record<string, Node>;
    element?: Node;
    items?: Node[];
    rest?: Node | null;
    innerType?: Node;
    in?: Node;
    entries?: Record<string, string>;
  };
}

/**
 * Every field a reader knows, one line each: `data.accounts[].kind: string?`. `?` may be left out,
 * `|null` may be null, `=default` is filled in when missing, `→transform` is rewritten on read.
 */
const fieldsOf = (schema: Node, at = '', flags = ''): string[] => {
  const {def} = schema;
  switch (def.type) {
    case 'optional':
      return fieldsOf(def.innerType ?? schema, at, `${flags}?`);
    case 'nullable':
      return fieldsOf(def.innerType ?? schema, at, `${flags}|null`);
    case 'default':
      return fieldsOf(def.innerType ?? schema, at, `${flags}=default`);
    case 'pipe':
      return fieldsOf(def.in ?? schema, at, `${flags}→transform`);
    case 'object':
      return [
        ...(at ? [`${at}: object${flags}`] : []),
        ...Object.entries(def.shape ?? {}).flatMap(([key, child]) => fieldsOf(child, at ? `${at}.${key}` : key)),
      ];
    case 'array':
      return [`${at}: array${flags}`, ...fieldsOf(def.element ?? schema, `${at}[]`)];
    case 'tuple': {
      // `users`: one row required, any number after it, all of one shape.
      const [first] = def.items ?? [];
      const rows = fieldsOf(first ?? schema, `${at}[]`);
      if (!first || !def.rest || fieldsOf(def.rest, `${at}[]`).join() !== rows.join()) {
        throw new Error(`${at}: the first row and the rest are not one shape`);
      }
      return [`${at}: tuple${flags}`, ...rows];
    }
    case 'enum':
      return [`${at}: enum(${Object.keys(def.entries ?? {}).join('|')})${flags}`];
    default:
      return [`${at}: ${def.type}${flags}`];
  }
};

/** A field line without its type: the path alone. */
const pathOf = (line: string): string => line.slice(0, line.indexOf(':'));

/** Every path a JSON value holds, arrays as `[]`. */
const pathsIn = (value: unknown, at = ''): string[] => {
  if (Array.isArray(value)) {
    return [at, ...value.flatMap(item => pathsIn(item, `${at}[]`))];
  }
  if (value !== null && typeof value === 'object') {
    return [
      ...(at ? [at] : []),
      ...Object.entries(value).flatMap(([key, child]) => pathsIn(child, at ? `${at}.${key}` : key)),
    ];
  }
  return [at];
};

const sorted = (list: Iterable<string>): string[] => [...new Set(list)].sort();

// zod's own types are generic over each schema; the walk needs only `def`, which every schema has.
const FROZEN_FIELDS = fieldsOf(frozenSchema as unknown as Node);
// Cast: the walk reads zod's own schema tree, which Node describes; the schema type does not expose it.
const TODAY_FIELDS = fieldsOf(exportEnvelopeSchema as unknown as Node);
const EVERY_PATH = sorted(FROZEN_FIELDS.map(pathOf));

/** What 3.0.0's restore screen shows for a picked, parsed file, in its own order (useExistingUser.ts). */
const restoreOn300 = (
  file: unknown,
): 'existingUser.invalidExport' | 'existingUser.invalidKey' | 'existingUser.newerVersion' | 'restores' => {
  const validation = validate300(file);
  if (!validation.success || !validation.data) {
    return 'existingUser.invalidExport';
  }
  if (!isValidKey300(validation.data.key)) {
    return 'existingUser.invalidKey';
  }
  if (isTooNew300(validation.data.version)) {
    return 'existingUser.newerVersion';
  }
  return 'restores';
};

describe('the v6 envelope’s fields are closed', () => {
  it('the frozen list is the frozen 3.0.0 reader’s: 132 lines, none added, removed, renamed or retyped', () => {
    expect(FROZEN_FIELDS).toEqual(readJson('fields.json'));
  });

  it('today’s reader knows exactly those fields, each of the same type', () => {
    expect(TODAY_FIELDS).toEqual(readJson('fields.json'));
  });

  it('today’s app still writes and accepts version 6, and nothing higher', () => {
    expect(CURRENT_EXPORT_VERSION).toBe(6);
    expect(VERSION_300).toBe(6);
    expect(isEnvelopeTooNew(6)).toBe(false);
    expect(isEnvelopeTooNew(7)).toBe(true);
  });

  it('the values the frozen reader pins are today’s: a bound changed in src/domain is a format change too', () => {
    expect({
      MAX_AMOUNT: pinned.MAX_AMOUNT,
      MAX_TEXT: pinned.MAX_TEXT,
      MAX_MONTH_START_DAY: pinned.MAX_MONTH_START_DAY,
      MAX_INTERVAL: pinned.MAX_INTERVAL,
      CADENCES: [...pinned.CADENCES],
      RULE_TARGETS: [...pinned.RULE_TARGETS],
    }).toEqual({
      MAX_AMOUNT,
      MAX_TEXT,
      MAX_MONTH_START_DAY,
      MAX_INTERVAL,
      CADENCES: [...CADENCES],
      RULE_TARGETS: [...RULE_TARGETS],
    });
    for (const amount of [0, 0.00004, 0.00005, 1.23456, 1e13]) {
      expect(pinned.toMoneyUnits(amount)).toBe(toMoneyUnits(amount));
    }
    for (const day of ['2026-02-28', '2026-02-29', '2024-02-29', '2026-11-31', '2026-1-01', 'x']) {
      expect({day, ok: pinned.isCalendarDay(day)}).toEqual({day, ok: isCalendarDay(day)});
    }
    for (const type of ['Borrow', 'borrowing', ' BORROW ', 'Lend', 'lent', '', 'x']) {
      expect(pinned.normalizeDebtType(type)).toBe(normalizeDebtType(type));
    }
  });
});

describe('a file carrying every v6 field (frozen/v3.0.0/full-v6-file.json)', () => {
  const file = readJson('full-v6-file.json');

  it('really carries every field the format has', () => {
    expect(sorted(pathsIn(file))).toEqual(EVERY_PATH);
  });

  it('comes through 3.0.0’s reader whole: every field kept, none changed', () => {
    const result = validate300(file);
    expect(result.error).toBeUndefined();
    expect(result.data).toEqual(file);
    expect(restoreOn300(file)).toBe('restores');
  });

  it('comes through today’s reader whole: a field a later change dropped or renamed would be missing here', () => {
    const result = validateExportEnvelope(file);
    expect(result.error).toBeUndefined();
    expect(result.data).toEqual(file);
  });

  it('a field v6 does not have is dropped by both readers without a word: why a new field must be version 7', () => {
    // Cast: a JSON copy of the fixture, whose data holds an expenses array; a wrong shape fails the assertions below.
    const withMore = JSON.parse(JSON.stringify(file)) as {data: {expenses: Array<Record<string, unknown>>}};
    const [expense] = withMore.data.expenses;
    if (!expense) {
      throw new Error('the file has no expense');
    }
    expense['tags'] = 'work,travel';
    for (const validate of [validate300, validateExportEnvelope]) {
      const result = validate(withMore);
      expect(result.success).toBe(true);
      expect(result.data).toEqual(file);
    }
  });

  it('marked version 7, 3.0.0 refuses it with its "newer version" message and restores none of it; so does today’s app', () => {
    // Cast: a parsed backup file is a plain object.
    const newer = {...(file as Record<string, unknown>), version: 7};
    expect(restoreOn300(newer)).toBe('existingUser.newerVersion');
    const today = validateExportEnvelope(newer);
    expect(today.success).toBe(true);
    expect(isValidExportKey(today.data?.key)).toBe(true);
    expect(isEnvelopeTooNew(today.data?.version)).toBe(true);
  });

  it.each([
    ['a negative amount', (d: Draft) => Object.assign(d.data.expenses[0] ?? {}, {amount: -1})],
    ['a day off the calendar', (d: Draft) => Object.assign(d.data.transfers[0] ?? {}, {date: '2026-02-31'})],
    ['a month start day of 29', (d: Draft) => Object.assign(d.data.users[0] ?? {}, {monthStartDay: 29})],
    ['an unknown cadence', (d: Draft) => Object.assign(d.data.recurring[0] ?? {}, {cadence: 'hourly'})],
    [
      'a rule that ends before it starts',
      (d: Draft) => Object.assign(d.data.recurring[0] ?? {}, {endDate: '2026-10-01'}),
    ],
    ['text of 201 characters', (d: Draft) => Object.assign(d.data.categories[0] ?? {}, {name: 'x'.repeat(201)})],
    ['no user', (d: Draft) => d.data.users.splice(0)],
  ])('3.0.0 and today refuse the same file with the same words: %s', (_what, spoil) => {
    // Cast: a JSON copy of the fixture, edited below as a Draft.
    const spoiled = JSON.parse(JSON.stringify(file)) as Draft;
    spoil(spoiled);
    const then = validate300(spoiled);
    expect(then.success).toBe(false);
    expect(validateExportEnvelope(spoiled)).toEqual(then);
  });
});

/** The full file, loosely typed, for the cases that spoil one field of it. */
interface Draft {
  data: Record<'users' | 'categories' | 'expenses' | 'transfers' | 'recurring', Array<Record<string, unknown>>>;
}

describe('a file today’s export writes from a database that uses every v6 field', () => {
  let file: unknown;

  beforeAll(async () => {
    await services.deleteAllData();
    const userId = await services.createUser('Asha', 'asha@example.com');
    await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
    await setMonthStartDay(userId, 7);
    const cash = defaultAccountId(userId);
    const bank = await createAccount(userId, {
      name: 'HDFC',
      type: 'bank',
      openingBalance: 5000,
      openingDate: '2026-10-01',
      icon: 'landmark',
      color: '#224466',
      kind: 'Salary',
    });
    const food = await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
    await seedIncomeCategory(userId, 'freelance', {name: 'Freelance'});
    const lunch = await services.createExpense(userId, 'Lunch', 250, 'with Rohit', food, '2026-11-05T10:00:00', {
      accountId: bank,
    });
    // A refund to another account than its expense's: the only refund that names one.
    await createRefund(lunch, {amount: 50, date: '2026-11-06T09:00:00', note: 'cold', accountId: cash});
    await services.createIncome(userId, {
      categoryId: 'freelance',
      amount: 200,
      date: '2026-11-02',
      note: 'logo',
      accountId: bank,
    });
    await services.upsertBudget(
      userId,
      4000,
      {kind: 'recurring', start: '2026-11'},
      {budgetType: 'category', categoryId: food},
    );
    await createTransfer(userId, {
      fromAccountId: bank,
      toAccountId: cash,
      amount: 750,
      date: '2026-11-06',
      note: 'ATM',
    });
    await createCheckpoint(userId, {
      accountId: bank,
      balance: 4000,
      date: '2026-11-08',
      gap: 0,
      kind: 'adjustment',
      note: '',
    });
    // One rule of each target, each due once by the 2nd, so each makes a row that names it.
    const rule = {cadence: 'monthly', interval: 1, startDate: '2026-11-01', remindDaysBefore: 2} as const;
    await createRule(
      userId,
      {
        ...rule,
        target: 'expense',
        title: 'Rent',
        categoryId: food,
        accountId: bank,
        toAccountId: null,
        amount: 18000,
        endDate: '2027-10-31',
      },
      '2026-10-30',
    );
    await createRule(
      userId,
      {
        ...rule,
        target: 'income',
        title: 'Salary',
        categoryId: defaultIncomeCategoryId(userId),
        accountId: bank,
        toAccountId: null,
        amount: 50000,
        endDate: null,
      },
      '2026-10-30',
    );
    await createRule(
      userId,
      {
        ...rule,
        target: 'transfer',
        title: 'SIP',
        categoryId: '',
        accountId: bank,
        toAccountId: cash,
        amount: 1000,
        endDate: null,
      },
      '2026-10-30',
    );
    expect((await materialiseDue(userId, '2026-11-02')).written).toBe(3);
    // Two let-go settlements: one makes an expense (they owed), one money in (the user owed).
    const rohit = await services.createDebtor('Rohit', userId, 'user', 'Person', '#555555');
    await services.createDebt(userId, 500, 'Rent', rohit, '2026-11-04T09:00:00', 'Lend', {accountId: bank});
    await settlePerson(userId, {
      debtorId: rohit,
      amount: 200,
      date: '2026-11-07T10:00:00',
      way: 'letGo',
      categoryId: food,
      description: 'Settled up',
      title: 'Rohit',
    });
    const meera = await services.createDebtor('Meera', userId, 'user', 'Person', '#666666');
    await services.createDebt(userId, 300, 'Tickets', meera, '2026-11-04T09:00:00', 'Borrow', {accountId: bank});
    await settlePerson(userId, {
      debtorId: meera,
      amount: 100,
      date: '2026-11-07T11:00:00',
      way: 'letGo',
      categoryId: defaultIncomeCategoryId(userId),
      description: 'Settled up',
      title: 'Meera',
    });
    expect(await database.get('recurring_rules').query().fetchCount()).toBe(3);
    const data = await getAllData();
    // A file as the export writes it: through JSON, as on disk.
    file = JSON.parse(JSON.stringify({key: generateUniqueKey(), version: CURRENT_EXPORT_VERSION, data}));
  });

  it('uses every field the format has, so nothing below is true only because a field was absent', () => {
    expect(sorted(pathsIn(file))).toEqual(EVERY_PATH);
  });

  it('holds no path the format does not have: today’s writer adds no field to v6', () => {
    expect(sorted(pathsIn(file)).filter(at => !EVERY_PATH.includes(at))).toEqual([]);
  });

  it('comes through 3.0.0’s reader whole, and 3.0.0 restores it', () => {
    const result = validate300(file);
    expect(result.error).toBeUndefined();
    expect(result.data).toEqual(file);
    expect(restoreOn300(file)).toBe('restores');
  });

  it('reads the same through today’s reader as through 3.0.0’s', () => {
    expect(validateExportEnvelope(file)).toEqual(validate300(file));
  });
});
