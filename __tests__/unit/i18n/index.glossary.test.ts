/**
 * Ruling D-J (design audit 2026-12, Phase 7): plainer words, the figures
 * unchanged. Each pair is a word the ruling names and the key that now says
 * it (P5-L1 Check gap, P5-L4 Pay X bill and the owed-side moves line, P5-L5
 * one plan rule per section, P5-L6 meter Left). The old words are denied for
 * good in index.wordDenyList.test.ts.
 */
import en from '../../../src/i18n/locales/en.json';

const valueOf = (dotted: string): unknown =>
  dotted.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], en);

it.each([
  // P5-L6: the meter's figure no longer collides with the plan name Free.
  ['home.meterLeft', 'Left'],
  ['home.meterLeftOf', '{{amount}} left of {{budget}}'],
  // P5-L1: "Unexplained" read as an error.
  ['accounts.unexplained', 'Check gap'],
  ['reports.unexplained', 'Check gap'],
  ['trends.gapsLine', 'Value change {{value}} · Check gap {{unexplained}} (gaps found {{gross}})'],
  // Owed on Net worth and Money (the Debts hero already reads it, P5-L2).
  ['accounts.youOweNet', 'You owe, net'],
  ['accounts.heldMinusOwed', 'Held − You owe'],
  // D-B: when people owe you more, the word turns with the sign (as on Debts) and the figure stays positive.
  ['accounts.owedToYouNet', 'Owed to you, net'],
  ['accounts.heldPlusOwedToYou', 'Held + Owed to you'],
  // P5-L4: a move into a card or loan is paying its bill.
  ['recurring.payBill', 'Pay {{account}} bill'],
  ['accounts.repeatPayBillTitle', 'Pay {{name}} bill'],
  ['accounts.movesLine', 'Moves (net)'],
  ['accounts.movesLineOwed', 'Borrowed less paid back'],
  // P5-L5: Home's one way into Coming up says "plan" once, as its hint.
  ['home.comingUpHint', 'Plans, not in any total'],
  // The quick-add surfaces use the app's noun (Spent), as the form does ("Edit spent").
  ['transaction.addTitle', 'Add spent'],
  ['widget.addExpense', 'Add spent'],
  ['quickAdd.expenseTitle', 'Add spent'],
  ['intents.addExpense', 'Add spent'],
  ['intents.controlName', 'Add spent'],
  // Text budget (carried from Phase 4): the empty Money list says one sentence; the empty state shows "no accounts".
  ['money.noAccounts', 'Add the cash and bank accounts you hold.'],
])('%s reads "%s"', (key, words) => {
  expect(valueOf(key)).toBe(words);
});
