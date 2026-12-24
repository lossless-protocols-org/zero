/**
 * The rule form's guards (audit 2026-12-24, B112, B116, B117, B167, B168, B169, B175): one write
 * per tap however fast the taps come, an account that can pay after a switch to Spent, a question
 * before Pause drops what was typed, no Pause where it would do nothing, a reason while a rule
 * still waits for a category or an account, and a rule that is gone said as gone.
 */
import {act, waitFor} from '@testing-library/react-native';
import {useRuleForm} from '../../../../../src/features/recurring/hooks/useRuleForm';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {seedRule} from '../../../../harness/recurringSeed';
import {answerNextDialog, dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {renderHookInApp} from '../../../../harness/render';
import {getRuleById, getRules} from '../../../../../src/data/services/recurringService';
import {SheetManager} from 'react-native-actions-sheet';
import {setAccountArchived} from '../../../../../src/data/services/accountService';
import {softDeleteCategoryById} from '../../../../../src/data/services/categoryService';
import {store} from '../../../../../src/store/store';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {goBack} from '../../../../../src/platform/navigationUtils';
import * as producers from '../../../../../src/pro/producers';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  resetDialogs();
  jest.mocked(goBack).mockClear();
  jest.spyOn(producers, 'rerunProducers').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

const opened = async (ruleId?: string) => {
  const hook = await renderHookInApp(() => useRuleForm(ruleId));
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook.result;
};

/** Picks From in the account sheet, as a tap on its row does. */
const pickFrom = async (result: Awaited<ReturnType<typeof opened>>, accountId: string) => {
  jest.spyOn(SheetManager, 'show').mockImplementation(async (_sheet, options) => {
    (options as {payload: {onSelect: (picked: string) => void}}).payload.onSelect(accountId); // the picker's own payload
    return undefined;
  });
  await act(async () => result.current.pickAccount('from'));
};

describe('a move turned into Spent', () => {
  it('leaves savings for an account that can pay, and the rule saves', async () => {
    const result = await opened();
    await act(async () => result.current.setTarget('transfer'));
    await pickFrom(result, seed.fund);
    expect(result.current.from?.id).toBe(seed.fund);
    await act(async () => result.current.setTarget('expense'));
    expect(result.current.from?.id).toBe(seed.cash);
    await act(async () => {
      result.current.setTitle('Fee');
      result.current.setAmount('500');
      result.current.setCategoryId(seed.snacks);
    });
    expect(result.current.isValid).toBe(true);
    await act(() => result.current.save());
    expect(dialogsSaid()).toEqual([]);
    expect(await getRules(seed.userId)).toEqual([expect.objectContaining({title: 'Fee', accountId: seed.cash})]);
  });

  it('keeps an account that can pay', async () => {
    const result = await opened();
    await act(async () => result.current.setTarget('transfer'));
    await pickFrom(result, seed.card);
    await act(async () => result.current.setTarget('expense'));
    expect(result.current.from?.id).toBe(seed.card);
  });
});

describe('two taps before the screen redraws', () => {
  it('add one rule', async () => {
    const result = await opened();
    await act(async () => {
      result.current.setTitle('Tea');
      result.current.setAmount('10');
      result.current.setCategoryId(seed.snacks);
    });
    await act(async () => {
      await Promise.all([result.current.save(), result.current.save()]);
    });
    expect(await getRules(seed.userId)).toHaveLength(1);
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('pause once and leave once', async () => {
    const id = await seedRule(seed);
    const result = await opened(id);
    await act(async () => {
      await Promise.all([result.current.togglePaused(), result.current.togglePaused()]);
    });
    expect((await getRuleById(id))?.status).toBe('paused');
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('a save that failed can be tried again', async () => {
    const result = await opened();
    await act(async () => {
      result.current.setTitle('Tea');
      result.current.setAmount('10');
      result.current.setCategoryId(seed.snacks);
    });
    jest.mocked(producers.rerunProducers).mockRejectedValueOnce(new Error('no'));
    await act(() => result.current.save());
    expect(dialogsSaid()).toEqual(['error: recurring.saveFailed']);
    await act(() => result.current.save());
    expect(goBack).toHaveBeenCalledTimes(1);
  });
});

describe('Pause with changes typed', () => {
  it('asks before dropping them, and Keep editing pauses nothing', async () => {
    const id = await seedRule(seed);
    const result = await opened(id);
    await act(async () => result.current.setAmount('1500'));
    answerNextDialog(false);
    await act(() => result.current.togglePaused());
    expect(dialogsSaid()).toEqual(['warning: dialog.discardChanges']);
    expect((await getRuleById(id))?.status).toBe('active');
    expect(goBack).not.toHaveBeenCalled();
    // Discard: the rule is paused as it was stored.
    await act(() => result.current.togglePaused());
    expect(await getRuleById(id)).toMatchObject({status: 'paused', amount: 18000});
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('asks nothing when nothing was typed', async () => {
    const id = await seedRule(seed);
    const result = await opened(id);
    await act(() => result.current.togglePaused());
    expect(dialogsSaid()).toEqual([]);
    expect((await getRuleById(id))?.status).toBe('paused');
  });
});

describe('Pause is offered only where it does something', () => {
  it('on a running and on a paused rule', async () => {
    const id = await seedRule(seed);
    const result = await opened(id);
    expect(result.current.canPause).toBe(true);
    await act(() => result.current.togglePaused());
    const again = await opened(id);
    expect(again.current.loaded?.status).toBe('paused');
    expect(again.current.canPause).toBe(true);
  });

  it('not on an ended rule', async () => {
    const id = await seedRule(seed, {cadence: 'everyNDays', endDate: '2026-11-01'}, '2026-11-02');
    const result = await opened(id);
    expect(result.current.loaded?.status).toBe('ended');
    expect(result.current.canPause).toBe(false);
  });

  it('not on a rule that waits for a category', async () => {
    const id = await seedRule(seed);
    await softDeleteCategoryById(seed.snacks);
    await store.dispatch(fetchCategories());
    const result = await opened(id);
    expect(result.current.loaded?.status).toBe('needsCategory');
    expect(result.current.canPause).toBe(false);
  });
});

describe('a rule that waits for the user', () => {
  it('needs a category: Update is off and says "Pick a category" until one is picked', async () => {
    const id = await seedRule(seed);
    await softDeleteCategoryById(seed.snacks);
    await store.dispatch(fetchCategories());
    const result = await opened(id);
    expect(result.current.isValid).toBe(false);
    expect(result.current.whyOff).toBe('transaction.pickCategory');
  });

  it('needs an account: Update is off and says so', async () => {
    const id = await seedRule(seed);
    await setAccountArchived(seed.bank, true);
    const result = await opened(id);
    expect(result.current.loaded?.status).toBe('needsAccount');
    expect(result.current.isValid).toBe(false);
    expect(result.current.whyOff).toBe('recurring.statusNeedsAccount');
  });
});

it('a rule that no longer exists is said to be missing, not opened as an empty form', async () => {
  const result = await opened('gone');
  expect(result.current.missing).toBe(true);
});
