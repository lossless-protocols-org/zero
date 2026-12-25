interface Searchable {
  code: string;
  name: string;
  symbol: string;
}

/** Currencies whose code, name or symbol contains `query` (case-insensitive). */
export const filterCurrencies = <T extends Searchable>(currencies: T[], query: string): T[] => {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return currencies;
  }
  return currencies.filter(
    ({code, name, symbol}) =>
      code.toLowerCase().includes(needle) ||
      name.toLowerCase().includes(needle) ||
      symbol.toLowerCase().includes(needle),
  );
};

/**
 * The currency list as the pickers show it (design audit 2026-12, O6): the
 * device's currency first, then the rest A–Z by name. A code the list does
 * not have, or none, leaves only the A–Z order. Returns a new array.
 */
export const orderCurrencies = <T extends Searchable>(currencies: readonly T[], deviceCode: string | null): T[] => {
  const byName = [...currencies].sort((a, b) => a.name.localeCompare(b.name));
  const device = byName.find(currency => currency.code === deviceCode);
  return device ? [device, ...byName.filter(currency => currency !== device)] : byName;
};
