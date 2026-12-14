/**
 * What the quick-add sheet hands to the full Add expense form when the user
 * asks for "More details" (2.8). One slot, taken once: both are React roots on
 * the same JS runtime, so a module variable is the whole handover.
 */
export interface QuickAddDraft {
  title: string;
  amount: string;
  categoryId: string;
  /** Reconcile's "Record what's missing" (3.0): the day and the account the missing expense belongs to. */
  date?: string;
  accountId?: string;
}

/** What reconcile hands to Add money in (3.0): the amount, day and account a missing income belongs to. */
export interface IncomeDraft {
  amount: string;
  /** 'YYYY-MM-DD'. */
  date: string;
  accountId: string;
}

// Nothing sets it since Check balance dropped "Record what's missing" (board a-count); kept until Add money in stops reading it.
let incomeDraft: IncomeDraft | null = null;

/** Returns the waiting income draft and clears it. */
export const takeIncomeDraft = (): IncomeDraft | null => {
  const taken = incomeDraft;
  incomeDraft = null;
  return taken;
};

let draft: QuickAddDraft | null = null;

export const setQuickAddDraft = (next: QuickAddDraft): void => {
  draft = next;
};

/** Returns the waiting draft and clears it, so a later Add starts empty. */
export const takeQuickAddDraft = (): QuickAddDraft | null => {
  const taken = draft;
  draft = null;
  return taken;
};

/** The fields both sides of the add form share (owner walk 2026-12-12). */
export interface EntryFields {
  amount: string;
  /** Spent's title, Money in's note. */
  text: string;
  /** An ISO datetime; Money in keeps only its day. */
  date: string;
}

/**
 * What the add form's Spent / Money in switch carries into the other side:
 * the shared fields as they are now, and as the screen opened, so the
 * discard guard still compares with the opening values, not the carried ones.
 */
export interface EntryCarry {
  now: EntryFields;
  opened: EntryFields;
  /**
   * The category picked on each side (D-09). A category belongs to its own side and never crosses;
   * each side hands back the other's untouched, so a look at the other side and back loses nothing.
   */
  kept?: KeptCategories;
}

interface KeptCategories {
  spentCategoryId?: string;
  inCategoryId?: string;
}
