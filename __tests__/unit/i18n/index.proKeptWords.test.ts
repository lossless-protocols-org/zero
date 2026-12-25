/**
 * A-20 (W11 Android device walk): "Remove Pro data" listed "25 accounts" but not that each goes
 * with its opening balance, which the item requires the dialogs to say. The account words now do.
 */
import en from '../../../src/i18n/locales/en.json';

it('the kept accounts say their opening balances go with them', () => {
  expect(en.pro.keptAccounts_one).toBe('{{count}} account with its opening balance');
  expect(en.pro.keptAccounts_other).toBe('{{count}} accounts with their opening balances');
});
