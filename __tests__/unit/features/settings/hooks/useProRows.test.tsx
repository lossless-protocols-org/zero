/**
 * Remove Pro data as ZERO_3.0_ENTITLEMENT.md §6 has it (audit 2026-11-29 M4):
 * the counts first, by kind, with a backup offered first; a backup asked for
 * and not saved removes nothing; a dismissed dialog removes nothing; then one
 * more confirm. People and their debts are never Pro data (H3). Real LokiJS.
 */
import {act, waitFor} from '@testing-library/react-native';
import {useProRows} from '../../../../../src/features/settings/hooks/useProRows';
import type {ExportOutcome} from '../../../../../src/data/backup/export/exportFiles';
import {createTransfer} from '../../../../../src/data/services/transferService';
import {createDebt, getAllDebtsByUserId} from '../../../../../src/data/services/debtService';
import {getAllDebtorsByUserId} from '../../../../../src/data/services/debtorService';
import {getAccounts} from '../../../../../src/data/services/accountService';
import {todayIsoDay} from '../../../../../src/domain/dates';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {answerDialogs, dialogsShown, resetDialogs} from '../../../../harness/mocks/dialogs';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderHookInApp} from '../../../../harness/render';
import * as services from '../../../../harness/services';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/pro/billing', () => ({
  nativeBilling: require('../../../../harness/fakeBilling').createFakeBilling(),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

let seed: AccountsSeed;
let ravi = '';
const exportData = jest.fn<Promise<ExportOutcome>, []>();

beforeEach(async () => {
  seed = await seedAccounts(); // Cash (default), HDFC, Amex, Index fund: 3 accounts besides the default
  await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.card,
    amount: 500,
    date: todayIsoDay(),
    note: '',
  });
  ravi = await services.createDebtor('Ravi', seed.userId, 'user', 'Friends', '');
  await createDebt(seed.userId, 5000, '', ravi, `${todayIsoDay()}T09:00:00`, 'Lend', {accountId: seed.bank});
  resetDialogs();
  exportData.mockReset().mockResolvedValue('saved');
  setMockTranslations({
    'pro.keptAccounts': '{{count}} accounts',
    'pro.keptTransfers': '{{count}} moves',
    'pro.keptRemoveAsk': 'Pro data kept: {{list}}.',
    'pro.keptRemoveConfirm': 'Remove {{list}}?',
  });
  await act(async () => setEntitlement({state: 'expired'}));
});
afterEach(async () => {
  setMockTranslations({});
  await act(async () => resetEntitlement());
});

const open = async () => {
  const hook = await renderHookInApp(() => useProRows());
  await waitFor(() => expect(hook.result.current.keptCount).toBeGreaterThan(0));
  return hook;
};
const accountsLeft = async () => (await getAccounts(seed.userId)).length;

it('says what is kept, by kind, offers a backup first, then asks once more; Ravi and his 5,000 stay', async () => {
  const {result} = await open();
  await act(async () => result.current.removeKept(exportData));
  // The test's t does not pick plural forms: the words are the keys' own, the counts are real.
  const list = '3 accounts, 1 moves';
  expect(dialogsShown()).toEqual([
    {type: 'info', message: `Pro data kept: ${list}.`, okLabel: 'settings.export', cancelLabel: 'common.skip'},
    // X1: removing data is a danger dialog that names its verb.
    {
      type: 'warning',
      tone: 'danger',
      message: `Remove ${list}?`,
      okLabel: 'pro.keptRemove',
      cancelLabel: 'common.cancel',
    },
    {type: 'success', message: 'pro.keptRemoved'},
  ]);
  expect(exportData).toHaveBeenCalledTimes(1);
  expect(await accountsLeft()).toBe(1);
  expect((await getAllDebtorsByUserId(seed.userId)).map(person => person.title)).toEqual(['Ravi']);
  expect((await getAllDebtsByUserId(seed.userId)).map(d => [d.amount, d.accountId])).toEqual([[5000, seed.cash]]);
});

it.each<ExportOutcome>(['cancelled', 'failed'])('a backup asked for and %s removes nothing', async outcome => {
  exportData.mockResolvedValue(outcome);
  const {result} = await open();
  await act(async () => result.current.removeKept(exportData));
  expect(dialogsShown().map(said => `${said.type}: ${said.message}`)).toEqual([
    'info: Pro data kept: 3 accounts, 1 moves.',
    'error: pro.keptBackupFailed',
  ]);
  expect(await accountsLeft()).toBe(4);
});

it('Skip the backup, then Cancel: nothing removed and nothing exported', async () => {
  const {result} = await open();
  answerDialogs([false, false]);
  await act(async () => result.current.removeKept(exportData));
  expect(dialogsShown().map(said => said.type)).toEqual(['info', 'warning']);
  expect(exportData).not.toHaveBeenCalled();
  expect(await accountsLeft()).toBe(4);
});

it('a dismiss of the backup question is not Skip: nothing removed, no confirm (X1)', async () => {
  const {result} = await open();
  answerDialogs(['dismissed']);
  await act(async () => result.current.removeKept(exportData));
  expect(dialogsShown().map(said => said.type)).toEqual(['info']);
  expect(exportData).not.toHaveBeenCalled();
  expect(await accountsLeft()).toBe(4);
});

it('two taps on Remove in one frame ask once', async () => {
  const {result} = await open();
  await act(async () => {
    await Promise.all([result.current.removeKept(exportData), result.current.removeKept(exportData)]);
  });
  expect(dialogsShown().filter(said => said.type === 'info')).toHaveLength(1);
  expect(exportData).toHaveBeenCalledTimes(1);
});
