import type {NavigatorScreenParams} from '@react-navigation/native';
import type {IsoDay} from '../domain/types';
import type {AccountClass, AccountSide} from '../domain/accounts';

export type TabParamList = {
  HomeScreen: undefined;
  ReportsScreen: undefined;
  CategoryScreen: undefined;
  MoneyScreen: undefined;
  /** What is owed: people for everyone; cards and loans with Pro (approved model A2). */
  DebtsScreen: undefined;
};

/**
 * Routes carry ids, never display copies (M19, v2.7.1): a name, amount or
 * colour passed along goes stale the moment it is edited elsewhere. Screens
 * read the current row.
 */
export type HomeStackParamList = {
  TabStack: NavigatorScreenParams<TabParamList>;
  SettingsScreen: undefined;
  DiagnosticsScreen: undefined;
  /** What leaves this device (P5-B1): a pushed page from Settings, once a dialog. */
  WhatLeavesScreen: undefined;
  /** Licences (C-24): the bundled notices of zero, its libraries and its font; a pushed page from Settings. */
  LicencesScreen: undefined;
  /** "What's new in 3.0": opened once by the app itself, on an install that updated from before 3.0. */
  WhatsNewScreen: undefined;
  AddTransactionsScreen: undefined;
  /** The quick-add sheet over the app (zero://quick): which entry, and a widget chip's category. */
  /** `amount` and `title`: "Add again" opens the sheet filled in (validated in linking.ts). */
  QuickAddScreen:
    {kind?: 'expense' | 'income'; categoryId?: string; amount?: string; title?: string; accountId?: string} | undefined;
  UpdateTransactionScreen: {expenseId: string};
  /** Records (no refundId) or edits money that came back on an expense. */
  RefundScreen: {expenseId: string; refundId?: string};
  /** `yearMonth`: the month the Money tab showed; the date defaults into it. */
  AddIncomeScreen: {yearMonth?: string};
  UpdateIncomeScreen: {incomeId: string};
  /** `kind` 'income': a money-in category (Pro, 3.0); otherwise an expense one. */
  AddCategoryScreen: {kind?: 'income'} | undefined;
  UpdateCategoryScreen: {categoryId: string};
  EverydayTransactionScreen: {isDate: IsoDay};
  /** A category's rows for a month, or (Reports' custom range) for any two days. */
  CategoryTransactionScreen:
    {categoryId: string; yearMonth: string} | {categoryId: string; range: {from: IsoDay; to: IsoDay}};
  AddDebtorScreen: undefined;
  IndividualDebtsScreen: {debtorId: string};
  AddDebtsScreen: {debtorId: string};
  UpdateDebtScreen: {debtId: string};
  UpdateDebtorScreen: {debtorId: string};
  /** Settle up with a person (board a-settle): paid back, or let go. Free and Pro. */
  SettleScreen: {debtorId: string};
  // Pro (3.0, plan P8). Mounted only while Pro is applied (ProStack.tsx, L8); names also in proLinks.ts.
  /** One account, or one person (a `debtors` row) read as an account (boards a-account, a-person). */
  AccountScreen: {accountId: string} | {debtorId: string};
  /** No accountId: a new account. `side`: Held (from Money) or Owed (from Debts) chosen at the start. */
  /** `accountClass` (older callers): read as its side. */
  AccountFormScreen: {accountId?: string; side?: AccountSide; accountClass?: AccountClass} | undefined;
  /** No transferId: a new move (board a-move), From and To filled from the ids given. */
  /** A person in From or To (`fromDebtorId`, `toDebtorId`) makes it a borrow or a lend through the account. */
  /** `toAccountId` and `amount`: paying a card's bill starts with the card and what is owed filled in. */
  TransferScreen:
    | {
        transferId?: string;
        fromAccountId?: string;
        toAccountId?: string;
        fromDebtorId?: string;
        toDebtorId?: string;
        amount?: number;
        /** D6: a lend or borrow with a person, edited here (Pro; UpdateDebtScreen stays Free's form). */
        debtId?: string;
      }
    | undefined;
  /** `checkpointId`: open that check to edit it, with Remove this check at the foot (A1). */
  ReconcileScreen: {accountId: string; checkpointId?: string};
  NetWorthScreen: undefined;
  // Pro (3.0, plan P9).
  RecurringScreen: undefined;
  /** No ruleId: a new rule. */
  /** `fromEntryId`: the rule-made entry the edit was opened from; it and later ones follow the edit (REC-1). */
  RuleFormScreen: {ruleId?: string; fromEntryId?: string} | undefined;
  /** The occurrence of a "varies" rule waiting for its amount. */
  ConfirmRecurringScreen: {ruleId: string; index: number};
  AutoBackupScreen: undefined;
  BackupPassphraseScreen: undefined;
  RangeReportScreen: undefined;
  TrendsScreen: undefined;
};

export type OnboardingStackParamList = {
  WelcomeScreen: undefined;
  ExistingUserScreen: undefined;
  PersonalizeScreen: undefined;
  PickCategoriesScreen: undefined;
  ChooseCurrencyScreen: undefined;
};
