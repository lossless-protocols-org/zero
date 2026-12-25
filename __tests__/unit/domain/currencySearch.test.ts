/**
 * Tickets: M12. O6 (design audit 2026-12): the device's currency first, then A–Z by name.
 */
import {filterCurrencies, orderCurrencies} from '../../../src/domain/currencySearch';

const list = [
  {code: 'INR', name: 'Indian Rupee', symbol: '₹'},
  {code: 'USD', name: 'US Dollar', symbol: '$'},
  {code: 'EUR', name: 'Euro', symbol: '€'},
];

describe('filterCurrencies (one filter for the onboarding grid and the Settings sheet)', () => {
  it('returns the list unchanged for an empty or blank query', () => {
    expect(filterCurrencies(list, '')).toBe(list);
    expect(filterCurrencies(list, '   ')).toBe(list);
  });

  it('matches code, name or symbol, ignoring case and surrounding spaces', () => {
    expect(filterCurrencies(list, 'usd').map(c => c.code)).toEqual(['USD']);
    expect(filterCurrencies(list, ' rupee ').map(c => c.code)).toEqual(['INR']);
    expect(filterCurrencies(list, '€').map(c => c.code)).toEqual(['EUR']);
    expect(filterCurrencies(list, 'u').map(c => c.code)).toEqual(['INR', 'USD', 'EUR']);
  });
});

describe('orderCurrencies (O6: the device currency first, then A–Z by name)', () => {
  it('puts the device currency first and the rest in name order', () => {
    expect(orderCurrencies(list, 'USD').map(c => c.code)).toEqual(['USD', 'EUR', 'INR']);
  });

  it('a device currency not in the list, or none, leaves only the A–Z order', () => {
    expect(orderCurrencies(list, 'XYZ').map(c => c.code)).toEqual(['EUR', 'INR', 'USD']);
    expect(orderCurrencies(list, null).map(c => c.code)).toEqual(['EUR', 'INR', 'USD']);
  });

  it('does not change the list it was given', () => {
    const before = list.map(c => c.code);
    orderCurrencies(list, 'USD');
    expect(list.map(c => c.code)).toEqual(before);
  });
});
