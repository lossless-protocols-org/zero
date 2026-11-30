/**
 * Tickets: M33.
 */
import {entriesToCsv, type CsvView} from '../../../../../src/data/backup/export/csv';
import type {ExportData} from '../../../../../src/data/backup/export/validate';

/** The 2.7 call shape: expenses only. */
const expensesToCsv = (expenses: ExportData['expenses']): string => entriesToCsv({expenses, incomes: []});

const expense = (overrides: Partial<ExportData['expenses'][number]> = {}): ExportData['expenses'][number] => ({
  title: 'Chai',
  amount: 20,
  description: '',
  category: {name: 'Food'},
  date: '2026-07-15T10:30:00',
  ...overrides,
});

const lines = (csv: string) => csv.replace('﻿', '').split('\r\n');
/** What a Pro user sees: every account and every income category. */
const PRO: CsvView = {accounts: true, incomeCategories: true};

describe('entriesToCsv: expenses', () => {
  it('starts with a UTF-8 BOM so Excel decodes ₹ and non-Latin text', () => {
    expect(expensesToCsv([expense()]).startsWith('﻿')).toBe(true);
  });

  it('uses CRLF line endings and a header row', () => {
    const csv = expensesToCsv([expense()]);
    expect(csv).toContain('\r\n');
    expect(lines(csv)[0]).toBe('Date,Title,Description,Category,Amount,Type');
  });

  it('writes the date portion only and a plain dot-decimal amount', () => {
    const csv = expensesToCsv([expense({amount: 1234.56})]);
    expect(lines(csv)[1]).toBe('2026-07-15,Chai,,Food,1234.56,expense');
  });

  it('quotes fields containing commas', () => {
    const csv = expensesToCsv([expense({title: 'Lunch, with friends'})]);
    expect(lines(csv)[1]).toContain('"Lunch, with friends"');
  });

  it('doubles inner quotes per RFC 4180', () => {
    const csv = expensesToCsv([expense({title: 'The "best" chai'})]);
    expect(lines(csv)[1]).toContain('"The ""best"" chai"');
  });

  it('quotes fields containing newlines', () => {
    const csv = expensesToCsv([expense({description: 'line one\nline two'})]);
    expect(csv).toContain('"line one\nline two"');
  });

  it('keeps non-Latin text intact', () => {
    const csv = expensesToCsv([expense({title: 'चाय', category: {name: 'खाना'}})]);
    expect(csv).toContain('चाय');
    expect(csv).toContain('खाना');
  });

  it('sorts rows by date ascending regardless of input order', () => {
    const csv = expensesToCsv([
      expense({date: '2026-07-20T09:00:00', title: 'Later'}),
      expense({date: '2026-07-01T09:00:00', title: 'Earlier'}),
    ]);
    const body = lines(csv);
    expect(body[1]).toContain('Earlier');
    expect(body[2]).toContain('Later');
  });

  it('produces just the header (and trailing newline) for no expenses', () => {
    const csv = expensesToCsv([]);
    expect(lines(csv)).toEqual(['Date,Title,Description,Category,Amount,Type', '']);
  });

  it('never throws on missing description', () => {
    const noDescription = expense();
    delete (noDescription as {description?: string}).description;
    expect(() => expensesToCsv([noDescription])).not.toThrow();
  });
});

describe('formula injection', () => {
  const row = (title: string) => ({
    title,
    amount: 1,
    description: '',
    category: {name: 'X'},
    date: '2026-08-01',
  });

  it('neutralises fields a spreadsheet would execute as a formula', () => {
    const csv = expensesToCsv([row('=HYPERLINK("http://x","click")')]);
    // The apostrophe makes the cell literal text; spreadsheets do not show it.
    expect(csv).toContain("'=HYPERLINK");
  });

  it('covers every dangerous leading character, in every text column', () => {
    for (const prefix of ['=', '+', '-', '@', '\t', '\r']) {
      const value = `${prefix}danger`;
      const csv = expensesToCsv([
        {title: value, amount: 1, description: value, category: {name: value}, date: '2026-08-01'},
      ]);
      // Title, description and category: all three neutralised (a CR also forces quoting).
      const neutralised = csv.split(`'${prefix}danger`).length - 1;
      expect({prefix, neutralised}).toEqual({prefix, neutralised: 3});
    }
  });

  it('neutralises a formula hidden behind leading spaces (sheets trim them first)', () => {
    const csv = expensesToCsv([row('  =1+1')]);
    expect(csv).toContain("'  =1+1");
  });

  it('neutralises the full-width triggers East Asian spreadsheets also evaluate', () => {
    for (const prefix of ['\uFF1D', '\uFF0B', '\uFF0D', '\uFF20']) {
      expect(expensesToCsv([row(`${prefix}1+1`)])).toContain(`'${prefix}1+1`);
    }
  });

  it('neutralises a formula behind a zero-width space', () => {
    expect(expensesToCsv([row('\u200B=1+1')])).toContain("'\u200B=1+1");
  });

  it('still quotes a neutralised field that also contains a comma', () => {
    const csv = expensesToCsv([row('=A1,B1')]);
    expect(csv).toContain('"\'=A1,B1"');
  });

  it('leaves ordinary text and amounts alone', () => {
    const csv = expensesToCsv([row('Coffee')]);
    expect(csv).toContain('Coffee');
    expect(csv).not.toContain("'Coffee");
    // Amounts are not text columns: a negative value must stay parseable.
    expect(csv).not.toContain("'1");
  });
});

describe('entriesToCsv: refunds and incomes (export v5)', () => {
  it('writes a refund as its own row, under its expense title and category, with Type refund', () => {
    const csv = entriesToCsv({
      expenses: [
        expense({title: 'Shoes', amount: 3000, refunds: [{amount: 1200, date: '2026-07-20T12:00:00', note: 'size'}]}),
      ],
      incomes: [],
    });
    expect(lines(csv).slice(1, 3)).toEqual([
      '2026-07-15,Shoes,,Food,3000,expense',
      '2026-07-20,Shoes,size,Food,1200,refund',
    ]);
  });

  it('writes an income with its note as title (category when no note), amounts positive', () => {
    const csv = entriesToCsv(
      {
        expenses: [],
        incomes: [
          {amount: 50000, date: '2026-07-07', category: {name: 'Salary'}, note: 'July salary'},
          {amount: 3000, date: '2026-07-14', category: {name: 'Freelance'}, note: ''},
        ],
      },
      PRO,
    );
    expect(lines(csv).slice(1, 3)).toEqual([
      '2026-07-07,July salary,,Salary,50000,income',
      '2026-07-14,Freelance,,Freelance,3000,income',
    ]);
  });

  it('interleaves every type by day', () => {
    const csv = entriesToCsv({
      expenses: [expense({date: '2026-07-10T09:00:00', refunds: [{amount: 5, date: '2026-07-12T09:00:00', note: ''}]})],
      incomes: [{amount: 100, date: '2026-07-11', category: {name: 'Gift'}, note: ''}],
    });
    expect(
      lines(csv)
        .slice(1, 4)
        .map(line => line.split(',').pop()),
    ).toEqual(['expense', 'income', 'refund']);
  });
});

describe('entriesToCsv: accounts (3.0)', () => {
  const account = (name: string, isDefault = false) => ({
    name,
    type: 'bank',
    currency: 'INR',
    openingBalance: 0,
    openingDate: null,
    isDefault,
    accountStatus: true,
    sortOrder: 0,
    icon: '',
    color: '',
  });

  it('with one account there is no Account column: 2.8’s file exactly', () => {
    const csv = entriesToCsv({expenses: [expense({})], incomes: [], accounts: [account('Cash', true)]});
    expect(lines(csv)[0]).toBe('Date,Title,Description,Category,Amount,Type');
  });

  it('with several, each row names its account last: the default when omitted, a refund its expense’s unless it names one', () => {
    const csv = entriesToCsv(
      {
        expenses: [
          expense({
            title: 'Shoes',
            amount: 3000,
            account: 'Amex',
            refunds: [
              {amount: 1000, date: '2026-07-16T12:00:00', note: ''},
              {amount: 500, date: '2026-07-17T12:00:00', note: '', account: 'HDFC'},
            ],
          }),
        ],
        incomes: [{amount: 50000, date: '2026-07-18', category: {name: 'Salary'}, note: ''}],
        accounts: [account('Cash', true), account('Amex'), account('=HDFC')],
      },
      PRO,
    );
    expect(lines(csv)[0]).toBe('Date,Title,Description,Category,Amount,Type,Account');
    expect(
      lines(csv)
        .slice(1, 5)
        .map(line => line.split(',').pop()),
    ).toEqual(['Amex', 'Amex', 'HDFC', 'Cash']);
  });

  it('an account name is text a spreadsheet must not run', () => {
    const csv = entriesToCsv(
      {
        expenses: [expense({account: '=HYPERLINK("x")'})],
        incomes: [],
        accounts: [account('Cash', true), account('=HYPERLINK("x")')],
      },
      PRO,
    );
    expect(lines(csv)[1]).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

/**
 * Owner decision 4 (audit 2026-11-29): a CSV is a document for people, so it
 * holds what its reader's tier shows (ENTITLEMENT §6 "Exports"). Free sees no
 * accounts, and every money-in row under the one income category (§4:
 * "shown under the one Income heading"), its own category kept but not drawn.
 */
describe('entriesToCsv: a free user’s file holds only what Free shows', () => {
  const account = (name: string, isDefault = false) => ({
    name,
    type: 'bank',
    currency: 'INR',
    openingBalance: 0,
    openingDate: null,
    isDefault,
    accountStatus: true,
    sortOrder: 0,
    icon: '',
    color: '',
  });
  const incomeCategory = (name: string, sortOrder: number, categoryStatus = true) => ({
    name,
    kind: 'income' as const,
    sortOrder,
    categoryStatus,
  });
  const data = {
    expenses: [expense({title: 'Shoes', account: 'Amex'})],
    incomes: [
      {amount: 50000, date: '2026-07-18', category: {name: 'Salary'}, note: '', account: 'HDFC'},
      {amount: 3000, date: '2026-07-19', category: {name: 'Freelance'}, note: 'Logo job'},
      {amount: 700, date: '2026-07-20', category: {name: 'Freelance'}, note: ''},
    ],
    accounts: [account('Cash', true), account('Amex'), account('HDFC')],
    // Salary is the primary (lowest order among the active); Freelance came with a Pro backup.
    categories: [
      {name: 'Food', kind: 'expense' as const, sortOrder: 1},
      incomeCategory('Old', 5, false),
      incomeCategory('Freelance', 20),
      incomeCategory('Salary', 10),
    ],
  };

  it('has no Account column and no Pro income-category name, in any column', () => {
    const csv = entriesToCsv(data, {accounts: false, incomeCategories: false});
    expect(lines(csv)[0]).toBe('Date,Title,Description,Category,Amount,Type');
    expect(lines(csv).slice(1, 5)).toEqual([
      '2026-07-15,Shoes,,Food,20,expense',
      '2026-07-18,Salary,,Salary,50000,income',
      '2026-07-19,Logo job,,Salary,3000,income',
      // No note: the title was the category's name, and Free draws it under the one category.
      '2026-07-20,Salary,,Salary,700,income',
    ]);
    expect(csv).not.toMatch(/Freelance|Amex|HDFC/);
  });

  it('the default is the free file: a caller that forgets the tier shows nothing hidden', () => {
    expect(entriesToCsv(data)).toBe(entriesToCsv(data, {accounts: false, incomeCategories: false}));
  });

  it('a Pro user’s file is unchanged: every account and every income category', () => {
    const csv = entriesToCsv(data, PRO);
    expect(lines(csv)[0]).toBe('Date,Title,Description,Category,Amount,Type,Account');
    expect(lines(csv).slice(1, 5)).toEqual([
      '2026-07-15,Shoes,,Food,20,expense,Amex',
      '2026-07-18,Salary,,Salary,50000,income,HDFC',
      '2026-07-19,Logo job,,Freelance,3000,income,Cash',
      '2026-07-20,Freelance,,Freelance,700,income,Cash',
    ]);
  });
});
