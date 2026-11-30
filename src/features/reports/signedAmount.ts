/** An amount with its direction shown: "+₹289", "−₹300", "₹0". `format` formats a non-negative amount. */
export const signedAmount = (format: (amount: number) => string, amount: number): string => {
  if (amount > 0) {
    return `+${format(amount)}`;
  }
  return amount < 0 ? `−${format(-amount)}` : format(0);
};

/**
 * An amount that may be below zero, written as the app writes one: "−₹300" with the minus sign
 * (U+2212), never the hyphen the number formatter gives (REP-4). No "+" above zero: "₹289".
 */
export const amountOrMinus = (format: (amount: number) => string, amount: number): string =>
  amount < 0 ? `−${format(-amount)}` : format(amount);
