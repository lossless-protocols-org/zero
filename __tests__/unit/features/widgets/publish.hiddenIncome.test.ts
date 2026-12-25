/**
 * N-56 (launch fix run, Wave 12; ruling C7 extended): with amounts hidden, the widget's
 * money-in line shows the mask but a screen reader says "Money in hidden", as the summary
 * says "November spending hidden", never "bullet bullet bullet bullet". Real i18n (English),
 * real services on the LokiJS harness, the native module mocked.
 */
import type {WidgetSnapshot} from '../../../../src/features/widgets/snapshot';
import * as services from '../../../harness/services';
import {createIncome} from '../../../../src/data/services/incomeService';
import {publishWidgetSnapshot} from '../../../../src/features/widgets/publish';
import {widgetAmountsPreference} from '../../../../src/platform/widgetPreferences';

jest.mock('../../../../src/pro/entitlementStore', () =>
  require('../../../harness/mocks/entitlement').entitlementStoreMock(),
);

const mockWriteSnapshot = jest.fn<void, [string]>();
jest.mock('../../../../src/native/specs/NativeWidgetBridge', () => ({
  __esModule: true,
  default: {
    // Read at call time: imports are hoisted above this file's const, so the factory runs first.
    writeSnapshot: (json: string) => mockWriteSnapshot(json),
  },
}));

const NOW = new Date(2026, 10, 6, 12, 0, 0); // 6 Nov 2026, local

const lastSnapshot = (): WidgetSnapshot => {
  const call = mockWriteSnapshot.mock.calls.at(-1);
  if (!call) {
    throw new Error('nothing written');
  }
  return JSON.parse(call[0]) as WidgetSnapshot; // the publisher's own JSON.stringify of a WidgetSnapshot
};

const seed = async (): Promise<void> => {
  const userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  const food = await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
  await services.createExpense(userId, 'Groceries', 3000, '', food, '2026-11-02T10:00:00');
  await createIncome(userId, {categoryId: `inc_${userId}`, amount: 40_000, date: '2026-11-01', note: ''});
};

beforeEach(async () => {
  mockWriteSnapshot.mockClear();
  widgetAmountsPreference.set(true);
  await services.deleteAllData();
});

it('with amounts hidden, the money-in line is spoken as "Money in hidden", never the mask', async () => {
  await seed();
  widgetAmountsPreference.set(false);
  await publishWidgetSnapshot(NOW);
  const s = lastSnapshot();
  expect(s.incomeLine).toContain('••••'); // what the widget shows
  expect(s.labels.hiddenIncome).toBe('Money in hidden'); // what TalkBack and VoiceOver say
  expect(s.labels.hiddenIncome).not.toContain('•');
});

it('with amounts shown, nothing replaces the line: it is spoken as written', async () => {
  await seed();
  await publishWidgetSnapshot(NOW);
  const s = lastSnapshot();
  expect(s.incomeLine).not.toContain('••••');
  expect(s.labels.hiddenIncome).toBe('');
});
