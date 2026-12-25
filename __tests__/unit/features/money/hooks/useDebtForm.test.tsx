/**
 * Audit 2026-12-24 (B174, case DEBTA-103): a new debt asks for a description,
 * and spaces alone are not one. What is saved has no outer spaces.
 * Real store, services and LokiJS database.
 */
import {act} from '@testing-library/react-native';
import {useDebtForm} from '../../../../../src/features/money/hooks/useDebtForm';
import {getAllDebtsByUserIdAndDebtorId} from '../../../../../src/data/services/debtService';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {resetDialogs} from '../../../../harness/mocks/dialogs';
import * as services from '../../../../harness/services';
import {renderHookInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
afterEach(() => resetDialogs());

const addFor = async () => {
  const {userId} = await seedAccounts();
  const asha = await services.createDebtor('Asha', userId, null, 'Friends', null);
  const form = (await renderHookInApp(() => useDebtForm(asha))).result;
  await act(() => form.current.setDebtAmount('100'));
  return {form, asha, userId};
};

it('refuses a description of spaces only', async () => {
  const {form, asha, userId} = await addFor();
  await act(() => form.current.setDebtName('   '));
  expect(form.current.isValid).toBe(false);
  expect(form.current.nameSchema.issues('   ')).toHaveLength(1);
  await act(() => form.current.save());
  expect(await getAllDebtsByUserIdAndDebtorId(userId, asha)).toHaveLength(0);
});

it('saves the description without its outer spaces', async () => {
  const {form, asha, userId} = await addFor();
  await act(() => form.current.setDebtName('  Lunch '));
  expect(form.current.isValid).toBe(true);
  await act(() => form.current.save());
  expect((await getAllDebtsByUserIdAndDebtorId(userId, asha)).map(debt => debt.description)).toEqual(['Lunch']);
});
