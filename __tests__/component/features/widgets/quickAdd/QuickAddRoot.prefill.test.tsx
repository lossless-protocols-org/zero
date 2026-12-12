/**
 * What the Android window's root hands the sheet from the native launch
 * options (QuickAddActivity.getLaunchOptions).
 * manual-2026-12 F34 (A-301): the widget's "Add again" saved the copy on the
 * default account; the repeated entry's account now comes through as well.
 */
import {render, waitFor} from '@testing-library/react-native';
import {QuickAddRoot} from '../../../../../src/features/widgets/quickAdd/QuickAddRoot';
import {isOnboardedPreference} from '../../../../../src/platform/onboarding';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

type SheetProps = {prefill?: {amount: string; text: string; accountId?: string}};
const mockSheet = jest.fn<null, [SheetProps]>(() => null);
jest.mock('../../../../../src/features/widgets/quickAdd/QuickAddSheet', () => ({
  QuickAddSheet: (props: SheetProps) => mockSheet(props),
}));

const prefillFor = async (props: Record<string, string>) => {
  mockSheet.mockClear();
  isOnboardedPreference.set(false); // no session to start: only the props matter here
  await render(<QuickAddRoot {...props} />);
  await waitFor(() => expect(mockSheet).toHaveBeenCalled());
  return mockSheet.mock.calls.at(-1)?.[0].prefill;
};

it('opens "Add again" filled in with the repeated entry\'s account', async () => {
  expect(
    await prefillFor({kind: 'expense', categoryId: 'c1', amount: '60', title: 'Milk', accountId: 'acc_bank'}),
  ).toEqual({amount: '60', text: 'Milk', accountId: 'acc_bank'});
});

it('names no account when the launch options carry none (the native side sends "")', async () => {
  expect(await prefillFor({kind: 'expense', categoryId: 'c1', amount: '60', title: 'Milk', accountId: ''})).toEqual({
    amount: '60',
    text: 'Milk',
  });
});
