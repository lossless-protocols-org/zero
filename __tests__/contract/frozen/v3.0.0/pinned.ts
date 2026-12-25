// FROZEN: the seven values 3.0.0's backup validator reads from src/domain, each copied as 3.0.0 ships it
// (base c634b6c, 2026-12-12): limits.ts, money.ts, dates.ts, period.ts, recurrence.ts, debtType.ts.
// Copies, not imports, so a later edit in src/domain cannot change what the frozen reader accepts.
// Never edit; __tests__/contract/v6FormatFrozen.test.ts holds each to today's value.

// src/domain/limits.ts
export const MAX_AMOUNT = 1e13;
export const MAX_TEXT = 200;

// src/domain/money.ts
const MONEY_SCALE = 10_000;
export const toMoneyUnits = (amount: number): number => Math.round(amount * MONEY_SCALE);

// src/domain/dates.ts
const isIsoDay = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value);
const shiftIsoDay = (day: string, delta: number): string => {
  const [year, month, date] = day.split('-').map(Number);
  const shifted = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (date ?? 1) + delta));
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
};
export const isCalendarDay = (value: string): boolean => isIsoDay(value) && shiftIsoDay(value, 0) === value;

// src/domain/period.ts
export const MAX_MONTH_START_DAY = 28;

// src/domain/recurrence.ts
export const CADENCES = ['monthly', 'weekly', 'yearly', 'everyNDays'] as const;
export const MAX_INTERVAL = 366;
export const RULE_TARGETS = ['expense', 'income', 'transfer'] as const;

// src/domain/debtType.ts
const isBorrowType = (type: string | undefined | null): boolean =>
  typeof type === 'string' && type.trim().toLowerCase().startsWith('borrow');
export const normalizeDebtType = (type: string | undefined | null): 'Borrow' | 'Lend' =>
  isBorrowType(type) ? 'Borrow' : 'Lend';
