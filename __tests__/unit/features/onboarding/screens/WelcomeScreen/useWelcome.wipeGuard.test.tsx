/**
 * "Get Started" deletes whatever the database holds. The keep-or-delete prompt
 * only ran when a user row and transactions both existed, so transactions with
 * no user row (or debts and budgets with no transactions) went in one tap with
 * nothing on screen. Anything the user entered must be confirmed first.
 *
 * X1 (design audit 2026-12): "Keep" or "Start fresh" is a two-choice dialog
 * (showChoice); a dismiss is neither and deletes nothing.
 */
import {act, renderHook} from '@testing-library/react-native';
import {useWelcome} from '../../../../../../src/features/onboarding/screens/WelcomeScreen/useWelcome';
import {resetSession} from '../../../../../../src/store/rootReducer';
import {formatNumber} from '../../../../../../src/platform/numberFormat';
import {setMockTranslations} from '../../../../../harness/mocks/reactI18next';

const mockCounts: {byTable: Record<string, number>; entered: number; total: number} = {
  byTable: {},
  entered: 0,
  total: 0,
};
const mockDeleteAllData = jest.fn(() => Promise.resolve());
const mockShowDialog = jest.fn((_opts: {message: string}) => Promise.resolve(false));
type Choice = 'ok' | 'cancel' | 'dismissed';
const mockShowChoice = jest.fn((_opts: {message: string}): Promise<Choice> => Promise.resolve('cancel'));
const mockNavigate = jest.fn();

jest.mock('../../../../../../src/data/services/deleteService', () => ({
  countAllRecords: () => Promise.resolve(mockCounts),
  deleteAllData: () => mockDeleteAllData(),
}));
const mockWipeUserStorage = jest.fn((): string[] => []);
jest.mock('../../../../../../src/platform/storageInventory', () => ({wipeUserStorage: () => mockWipeUserStorage()}));
jest.mock('../../../../../../src/pro/producers', () => ({rerunProducers: () => Promise.resolve()}));
jest.mock('../../../../../../src/ui/context/DialogContext', () => ({
  useDialog: () => ({
    showDialog: mockShowDialog,
    showChoice: mockShowChoice,
    showAlert: jest.fn(() => Promise.resolve()),
  }),
}));
jest.mock('../../../../../../src/platform/navigationUtils', () => ({navigate: (name: string) => mockNavigate(name)}));
const mockDispatch = jest.fn();
jest.mock('../../../../../../src/store/hooks', () => ({useAppDispatch: () => mockDispatch}));
jest.mock('../../../../../../src/ui/hooks/useThemeColors', () => ({useThemeColors: () => ({})}));
jest.mock('react-i18next', () => require('../../../../../harness/mocks/reactI18next'));

/**
 * What countAllRecords would report for these rows. Which tables count as entered is the
 * service's rule (deleteService.test.ts checks it on a real database); this hook only reads it.
 */
const SEEDED = ['users', 'categories', 'currencies', 'accounts'];
const setCounts = (byTable: Record<string, number>) => {
  mockCounts.byTable = byTable;
  mockCounts.entered = Object.entries(byTable)
    .filter(([table]) => !SEEDED.includes(table))
    .reduce((sum, [, n]) => sum + n, 0);
  mockCounts.total = Object.values(byTable).reduce((sum, n) => sum + n, 0);
};

const pressGetStarted = async () => {
  const {result} = await renderHook(() => useWelcome());
  await act(() => result.current.handleNewUser());
};

beforeEach(() => {
  mockDeleteAllData.mockClear();
  mockWipeUserStorage.mockClear();
  mockShowDialog.mockClear();
  mockShowChoice.mockClear();
  mockNavigate.mockClear();
  mockDispatch.mockClear();
  mockShowDialog.mockImplementation(() => Promise.resolve(false));
  mockShowChoice.mockImplementation(() => Promise.resolve('cancel'));
});

describe('Get Started on a device that already holds records', () => {
  it('asks before deleting transactions that have no user row, and deletes nothing on cancel', async () => {
    setCounts({expenses: 5, categories: 8});
    await pressGetStarted();
    expect(mockShowDialog).toHaveBeenCalledTimes(1);
    expect(mockShowDialog.mock.calls[0]?.[0].message).toBe('welcome.deleteOrphanedConfirm');
    expect(mockDeleteAllData).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('deletes and continues once the orphaned records are confirmed', async () => {
    setCounts({expenses: 5, categories: 8});
    mockShowDialog.mockImplementation(() => Promise.resolve(true));
    await pressGetStarted();
    expect(mockDeleteAllData).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('PersonalizeScreen');
  });

  it('offers to keep debts or budgets that belong to a profile, even with no transactions', async () => {
    setCounts({users: 1, categories: 8, debts: 2});
    mockShowChoice.mockImplementationOnce(() => Promise.resolve('ok'));
    await pressGetStarted();
    expect(mockShowChoice.mock.calls[0]?.[0].message).toBe('welcome.existingRecordsPrompt');
    expect(mockDeleteAllData).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('asks before deleting people added as debtors, even with no debts', async () => {
    setCounts({users: 1, categories: 8, debtors: 2});
    await pressGetStarted();
    // "Start fresh", then the delete confirm (answered no).
    expect(mockShowChoice).toHaveBeenCalledTimes(1);
    expect(mockShowDialog).toHaveBeenCalledTimes(1);
    expect(mockDeleteAllData).not.toHaveBeenCalled();
  });

  it('a dismiss of "Keep or start fresh" is neither: no delete confirm, nothing deleted (X1)', async () => {
    setCounts({users: 1, categories: 8, expenses: 3});
    mockShowChoice.mockImplementationOnce(() => Promise.resolve('dismissed'));
    await pressGetStarted();
    expect(mockShowDialog).not.toHaveBeenCalled();
    expect(mockDeleteAllData).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('clears a leftover currency row rather than onboarding next to it', async () => {
    setCounts({currencies: 1});
    await pressGetStarted();
    expect(mockShowDialog).not.toHaveBeenCalled();
    expect(mockDeleteAllData).toHaveBeenCalledTimes(1);
  });

  it('still clears a profile with only seeded categories without asking', async () => {
    setCounts({users: 1, categories: 8});
    await pressGetStarted();
    expect(mockShowDialog).not.toHaveBeenCalled();
    expect(mockDeleteAllData).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('PersonalizeScreen');
  });
});

/**
 * Audit 2026-11-29 §7a: Get Started deleted the database but left the app's own storage (the
 * years cache, automatic backup switched on, the swipe hints), which Delete all clears. With
 * automatic backup left on, the next backup would replace the old file with the new, empty
 * record. It now clears the same storage, and only when it deletes.
 */
describe('Get Started clears the same storage Delete all clears', () => {
  it('when nothing was entered (a half-finished onboarding), without asking', async () => {
    setCounts({users: 1, categories: 8});
    await pressGetStarted();
    expect(mockShowDialog).not.toHaveBeenCalled();
    expect(mockDeleteAllData).toHaveBeenCalledTimes(1);
    expect(mockWipeUserStorage).toHaveBeenCalledTimes(1);
  });

  it('on an empty database too: storage left from an earlier install goes', async () => {
    setCounts({});
    await pressGetStarted();
    expect(mockDeleteAllData).not.toHaveBeenCalled();
    expect(mockWipeUserStorage).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('PersonalizeScreen');
  });

  it('after the user confirms deleting what they entered', async () => {
    setCounts({expenses: 5, categories: 8});
    mockShowDialog.mockImplementation(() => Promise.resolve(true));
    await pressGetStarted();
    expect(mockWipeUserStorage).toHaveBeenCalledTimes(1);
  });

  it('never when the user keeps the data or cancels', async () => {
    setCounts({users: 1, categories: 8, expenses: 3});
    mockShowChoice.mockImplementationOnce(() => Promise.resolve('ok')); // keep
    await pressGetStarted();
    setCounts({expenses: 5});
    await pressGetStarted(); // cancel
    expect(mockDeleteAllData).not.toHaveBeenCalled();
    expect(mockWipeUserStorage).not.toHaveBeenCalled();
  });

  it('never when the delete failed: the data is still there', async () => {
    setCounts({users: 1, categories: 8});
    mockDeleteAllData.mockImplementationOnce(() => Promise.reject(new Error('locked')));
    await pressGetStarted();
    expect(mockWipeUserStorage).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

/**
 * B01 / I-004: back to Welcome after naming, Get Started wiped the user row but the session kept
 * its id, so the next name was saved onto a row that was gone and onboarding was stuck on
 * "couldn't be saved". Like Delete all data, a fresh start ends the session.
 */
describe('a fresh start ends the session', () => {
  it('a fresh start after a saved name clears the session so the next name makes a new user', async () => {
    setCounts({users: 1, categories: 8, accounts: 1});
    await pressGetStarted();
    expect(mockDeleteAllData).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(resetSession());
    expect(mockNavigate).toHaveBeenCalledWith('PersonalizeScreen');
  });

  it('keeps the session when the user keeps the data or cancels', async () => {
    setCounts({users: 1, categories: 8, expenses: 3});
    mockShowChoice.mockImplementationOnce(() => Promise.resolve('ok')); // keep
    await pressGetStarted();
    await pressGetStarted(); // start fresh, then cancel the delete
    expect(mockDispatch).not.toHaveBeenCalled();
  });
});

// I-450 (R6): "already has 12000 transactions": the count is grouped the locale's way in both dialogs.
describe('the kept-data dialogs', () => {
  afterEach(() => setMockTranslations({}));

  it('write the number of transactions with the locale’s grouping', async () => {
    setMockTranslations({
      'welcome.existingDataPrompt': 'already has {{countText}} transactions',
      'welcome.deleteExistingConfirm': 'Delete all {{countText}} saved transactions',
    });
    setCounts({users: 1, categories: 8, expenses: 12000});
    await pressGetStarted();
    const grouped = formatNumber(12000);
    expect(grouped).not.toBe('12000');
    expect(mockShowChoice.mock.calls.at(-1)?.[0].message).toBe(`already has ${grouped} transactions`);
    expect(mockShowDialog.mock.calls.at(-1)?.[0].message).toBe(`Delete all ${grouped} saved transactions`);
  });
});
