/**
 * M19 (v2.7.1): edit screens read the row by id. A missing id is `null`
 * (deleted elsewhere), never an exception the screen would have to parse.
 */
import {database} from '../../../../src/data/database/database';
import * as services from '../../../harness/services';

it('reads each kind of row by id, with the category joined, and null for a missing id', async () => {
  await database.write(async () => {
    await database.unsafeResetDatabase();
  });
  const categoryId = await services.createCategory('Food', 'u1', 'pizza', '#111111', 'expense');
  const expenseId = await services.createExpense('u1', 'Lunch', 12, '', categoryId, '2026-10-30T12:00:00');
  const ravi = await services.createDebtor('Ravi', 'u1', 'user', 'Friends', '');
  const debtId = await services.createDebt('u1', 5, 'loan', ravi, '2026-10-30T12:00:00', 'Lend');

  const expense = await services.getExpenseById(expenseId);
  expect(expense?.title).toBe('Lunch');
  expect(expense?.category?.name).toBe('Food');
  expect((await services.getCategoryById(categoryId))?.name).toBe('Food');
  expect((await services.getDebtById(debtId))?.type).toBe('Lend');

  expect(await services.getExpenseById('nope')).toBeNull();
  expect(await services.getCategoryById('nope')).toBeNull();
  expect(await services.getDebtById('nope')).toBeNull();
});
