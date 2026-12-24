import {EMPTY_ANSWER_RECHECK_MS} from '../../src/pro/entitlementStore';

/**
 * Runs work in which the store names no purchase to someone who has Pro: the wait before zero asks
 * a second time passes at once. The clock itself stays real.
 */
export const throughEmptyAnswer = async <T>(run: () => Promise<T>): Promise<T> => {
  jest.useFakeTimers({doNotFake: ['Date']});
  try {
    const work = run();
    await jest.advanceTimersByTimeAsync(EMPTY_ANSWER_RECHECK_MS);
    return await work;
  } finally {
    jest.useRealTimers();
  }
};
