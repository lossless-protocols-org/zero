/**
 * Audit 2026-12-24 (B115, case NOTIF-103): a reminder is called what its row
 * is called: the rule's name, else its category, else, for a move, where it goes.
 */
import type {TFunction} from 'i18next';
import {reminderTitle} from '../../../../src/ui/hooks/useComingUp';

// The keys with their values, as the i18n mock of the suites says them.
const t = ((key: string, options?: Record<string, unknown>) =>
  options ? `${key} ${JSON.stringify(options)}` : key) as unknown as TFunction; // a stand-in with t's call shape
const item = {title: '', categoryName: '', target: 'transfer' as const, toAccountName: 'SBI', paysDebt: false};

it('an untitled move says where it goes, or that it pays a bill', () => {
  expect(reminderTitle(item, t)).toBe('recurring.moveTo {"account":"SBI"}');
  expect(reminderTitle({...item, paysDebt: true}, t)).toBe('recurring.payBill {"account":"SBI"}');
  expect(reminderTitle({...item, toAccountName: ''}, t)).toBe('recurring.kindMove');
});

it('a name wins, and an untitled expense keeps its category', () => {
  expect(reminderTitle({...item, title: 'To savings'}, t)).toBe('To savings');
  expect(reminderTitle({...item, target: 'expense', categoryName: 'Rentals'}, t)).toBe('Rentals');
});
