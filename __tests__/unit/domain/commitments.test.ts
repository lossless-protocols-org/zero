/**
 * What is already spoken for (UX revamp v2): which recurring entries take
 * money out of what the user can spend, what they add up to, and what the
 * accounts hold to spend. The sample household of the v2 design.
 */
import {
  billsInBudget,
  commitmentParts,
  foldByRule,
  lessOf,
  stillToPay,
  type Due,
} from '../../../src/domain/commitments';

const due = (over: Partial<Due>): Due => ({
  ruleId: 'r',
  index: 0,
  day: '2026-11-15',
  title: 'Netflix',
  target: 'expense',
  amount: 649,
  leaves: true,
  ...over,
});

const upcoming: Due[] = [
  due({ruleId: 'netflix'}),
  due({ruleId: 'milk', title: 'Milk', day: '2026-11-16', amount: 420}),
  due({ruleId: 'milk', title: 'Milk', day: '2026-11-23', amount: 420, index: 1}),
  due({ruleId: 'milk', title: 'Milk', day: '2026-11-30', amount: 420, index: 2}),
  due({ruleId: 'power', title: 'Electricity', day: '2026-11-20', amount: null}),
  due({ruleId: 'sip', title: 'SIP', day: '2026-11-25', target: 'transfer', amount: 5000}),
  due({ruleId: 'card', title: 'Card bill', day: '2026-11-28', target: 'transfer', amount: 9000}),
  due({ruleId: 'prime', title: 'Prime on the card', day: '2026-11-29', amount: 299, leaves: false}),
  due({ruleId: 'pay', title: 'Salary', day: '2026-12-01', target: 'income', amount: 85_000, leaves: false}),
  due({ruleId: 'rent', title: 'Rent', day: '2026-12-01', amount: 18_000}),
];

it('still to pay: what leaves money in hand (expenses from it, a card bill, money put away), never money in or a charge to a card', () => {
  const still = stillToPay(upcoming);
  expect(still.total).toBe(649 + 420 * 3 + 5000 + 9000 + 18_000);
  expect(still.items.map(item => item.title)).not.toContain('Salary');
  expect(still.items.map(item => item.title)).toContain('Card bill');
  expect(still.items.map(item => item.title)).not.toContain('Prime on the card');
  // A bill whose amount varies is named, never guessed.
  expect(still.varies).toEqual(['Electricity']);
});

it('bills in a budget are the recurring expenses only: a transfer is not spending', () => {
  // A recurring expense is spending whatever pays it, so the one charged to the card counts too.
  expect(billsInBudget(upcoming)).toBe(649 + 420 * 3 + 299 + 18_000);
  expect(billsInBudget([])).toBe(0);
});

it('sums exactly (no float drift)', () => {
  expect(stillToPay([due({amount: 0.1}), due({amount: 0.2})]).total).toBe(0.3);
  expect(lessOf(0.3, 0.1)).toBe(0.2);
});

it('less is exact', () => {
  expect(lessOf(186_650, 34_859)).toBe(151_791);
});

it('folds a rule that comes several times into one line with its sum', () => {
  const folded = foldByRule(stillToPay(upcoming).items);
  const milk = folded.find(item => item.ruleId === 'milk');
  expect(milk).toMatchObject({day: '2026-11-16', more: 2, sum: 1260});
  expect(folded.find(item => item.ruleId === 'power')).toMatchObject({more: 0, sum: null});
  expect(folded.map(item => item.ruleId)).toEqual(['netflix', 'milk', 'power', 'sip', 'card', 'rent']);
});

/**
 * H3, NEW-9 and owner ruling D-L (design audit 2026-12): Home's "Spending
 * bills" and Coming up's "Still to pay" are different sets, read from one
 * place. A card bill leaves money in hand (it counts in Still to pay, and the
 * screen says how much of it is card bills); an expense charged to a card is
 * a bill against the budget but leaves nothing in hand until the bill is paid.
 */
describe('commitmentParts', () => {
  const parts = commitmentParts([
    due({ruleId: 'rent', title: 'Rent', amount: 18_000}),
    due({ruleId: 'prime', title: 'Prime on the card', amount: 299, leaves: false}),
    due({ruleId: 'card', title: 'Card bill', target: 'transfer', amount: 9000, paysCard: true}),
    due({ruleId: 'loan', title: 'Loan repayment', target: 'transfer', amount: 4000}),
  ]);

  it('a card-charged expense is a spending bill and a charge, never still to pay', () => {
    expect(parts.bills).toBe(18_000 + 299);
    expect(parts.charged).toBe(299);
    expect(parts.still.items.map(item => item.title)).not.toContain('Prime on the card');
  });

  it('a card bill is still to pay and named as card bills, never a spending bill', () => {
    expect(parts.still.total).toBe(18_000 + 9000 + 4000);
    expect(parts.cardBills).toBe(9000);
  });

  it('agrees with the two sums it is built from', () => {
    const all = [due({}), due({ruleId: 'card', target: 'transfer', amount: 9000, paysCard: true})];
    expect(commitmentParts(all).bills).toBe(billsInBudget(all));
    expect(commitmentParts(all).still).toEqual(stillToPay(all));
  });
});

// Audit 2026-12-24 (B172, case CU-133): varying bills are counted by rule, not by name.
it('counts two varying rules of one name as two, and one rule due twice as one', () => {
  const sub = (ruleId: string, index: number): Due => ({
    ruleId,
    index,
    day: `2026-12-1${index}`,
    title: 'Sub',
    target: 'expense',
    amount: null,
    leaves: true,
  });
  expect(stillToPay([sub('a', 0), sub('b', 0)]).varies).toEqual(['Sub', 'Sub']);
  expect(stillToPay([sub('a', 0), sub('a', 1)]).varies).toEqual(['Sub']);
});
