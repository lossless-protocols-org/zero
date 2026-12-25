/**
 * Audit 2026-12-24 (B141, case CU-130): with zero left open in front over
 * midnight, what the rules owe for the new day is made then, not only when
 * zero next leaves and returns. The day clock every screen reads (useToday)
 * ticks; Coming up (always mounted under Home) runs the producers again.
 */
import {act} from '@testing-library/react-native';
import {useComingUp} from '../../../../src/ui/hooks/useComingUp';
import {rerunProducers} from '../../../../src/pro/producers';
import {seedAccounts} from '../../../harness/accountsSeed';
import {renderHookInApp} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../src/pro/producers', () => ({rerunProducers: jest.fn(async () => undefined)}));
const mockDay = {value: '2026-12-06'};
jest.mock('../../../../src/ui/hooks/useFreshWhileFocused', () => ({
  ...jest.requireActual('../../../../src/ui/hooks/useFreshWhileFocused'),
  useToday: () => mockDay.value,
}));

beforeEach(() => {
  mockDay.value = '2026-12-06';
  jest.mocked(rerunProducers).mockClear();
});

it('runs the producers again when the day changes, and not when it opens', async () => {
  await seedAccounts();
  const hook = await renderHookInApp(() => useComingUp([], true));
  expect(rerunProducers).not.toHaveBeenCalled();
  mockDay.value = '2026-12-07';
  await act(async () => hook.rerender({}));
  expect(rerunProducers).toHaveBeenCalledTimes(1);
  await act(async () => hook.rerender({}));
  expect(rerunProducers).toHaveBeenCalledTimes(1);
});

it('does nothing on a new day when it is off (no Pro)', async () => {
  await seedAccounts();
  const hook = await renderHookInApp(() => useComingUp([], false));
  mockDay.value = '2026-12-07';
  await act(async () => hook.rerender({}));
  expect(rerunProducers).not.toHaveBeenCalled();
});
