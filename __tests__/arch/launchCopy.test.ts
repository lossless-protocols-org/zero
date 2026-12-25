/**
 * The words 3.0 launches with, where a launch item fixed them (zero 3.0 launch fix run,
 * Wave 2). These read the real English, so a later edit that brings a ruled-out wording
 * back fails here. Keys named in the site page or the beta tester script are pinned too:
 * changing one means changing those documents.
 */
import en from '../../src/i18n/locales/en.json';

const flat = (node: unknown, prefix = ''): Array<[string, string]> =>
  typeof node === 'string'
    ? [[prefix, node]]
    : // Cast: the branch above has checked that node is a plain object of strings and objects.
      Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
        flat(value, prefix ? `${prefix}.${key}` : key),
      );
const all = flat(en);
const text = (key: string): string => {
  const found = all.find(([k]) => k === key);
  if (!found) {
    throw new Error(`no key ${key}`);
  }
  return found[1];
};

describe('G-08 and owner decision 11: what stays free', () => {
  it('no string says "forever"; the promise reads "with no time limit"', () => {
    expect(all.filter(([, value]) => /forever/i.test(value)).map(([key]) => key)).toEqual([]);
    expect(text('pro.whatsNewFree')).toBe('Everything you use today stays free, with no time limit.');
  });

  it('the purchase sheet does not open with "All of zero stays free."', () => {
    expect(text('pro.leadShort')).not.toMatch(/all of zero/i);
    expect(all.filter(([, value]) => /all of zero stays free/i.test(value))).toEqual([]);
  });

  // The free list (pro.staysFree) left the sheet on 2026-12-14 (owner: too much text); the lead
  // carries the promise, in the words owner decision 11 set.
  it('the purchase sheet’s lead promises what is free with no time limit', () => {
    expect(text('pro.leadShort')).toBe('Everything you use today stays free, with no time limit.');
  });

  it('the subscription card is titled with the product’s name', () => {
    expect(text('pro.monthly')).toBe('zero Pro Monthly');
  });

  // Pricing change 2026-12-13: where zero has no regular price for the currency, the launch price
  // note names its last day and nothing else.
  it('the launch price note names only the date: no price, no percentage', () => {
    const note = text('pro.launchPriceNote');
    expect(note.match(/\{\{\w+\}\}/g)).toEqual(['{{date}}']);
    expect(note).not.toMatch(/%|\d/);
  });

  // Pricing round 3, ruling 2: where the regular price is known, the note names both prices and
  // the day it changes. Every figure is filled in: the launch price is the store's own text, the
  // regular one comes from src/pro/regularPrice.ts. Never a percentage or a per-month figure.
  it('the launch price note with the regular price holds only date, nextDay, regular and price', () => {
    const note = text('pro.launchPriceNoteRegular');
    expect(note).toBe(
      "Launch price until {{date}}. From {{nextDay}} it's {{regular}} a year. Start before then and keep {{price}} while you stay subscribed.",
    );
    expect(note.match(/\{\{\w+\}\}/g)).toEqual(['{{date}}', '{{nextDay}}', '{{regular}}', '{{price}}']);
    expect(note).not.toMatch(/%|\d|month/);
  });

  // Ruling 4: people who used zero before 3.0 also read a thank-you line. It names no price.
  it('the thank-you line for people who used zero before Pro names no price', () => {
    const line = text('pro.launchThanks');
    expect(line).toBe('Thank you for using zero before Pro.');
    expect(line).not.toMatch(/\{\{|%|\d/);
  });

  it('no string offers a lifetime purchase or a thank-you price', () => {
    expect(
      all.filter(([key, value]) => /lifetime|thank-you price/i.test(value) || /^pro\.thanksNote/.test(key)),
    ).toEqual([]);
  });
});

describe('E-04 and owner decision 9: What’s new tells a 2.8 user what moved', () => {
  it('says money in is on Home and debts have their own tab', () => {
    expect(text('pro.whatsNewMoved')).toBe('Money in is now on Home. Debts have their own tab.');
    // Owner 2026-12-25: Pro is also behind the icon in Home's bar, and the line says so; still no reminders.
    expect(text('pro.whatsNewWhere')).toBe(
      'Find it any time in Settings, or from the sparkle at the top of any tab. zero will never interrupt you about it.',
    );
  });
});

describe('E-05 and owner decision 7: the free Debts tab names no tier', () => {
  it.each(['debtsTab.noNetWorth', 'debtsTab.noNetWorthShort'])('%s', key => {
    expect(text(key)).not.toMatch(/\bfree\b|\bpro\b/i);
    expect(text(key)).toMatch(/zero shows no net worth here/);
  });
});

describe('the documents agent’s wording faults', () => {
  it('N-13, N-17: an empty name or description is asked for in plain words', () => {
    expect(text('validation.categoryMinLength')).toBe('Enter a category name.');
    expect(text('validation.descriptionRequired')).toBe('Enter a description.');
  });
  it('N-58: the repeat shortcut says "entry", not "expense"', () => {
    expect(text('intents.repeatLastDescription')).toBe('Adds your last entry once more, without opening zero.');
  });
  it('B-02: Android names a purchase Play no longer returns without calling it a refund', () => {
    expect(text('pro.statusNotFound')).toBe('Not found on this Google account. Tap Restore purchases.');
  });
  it('A-11: the automatic backup help says a second backup on a day replaces the first', () => {
    expect(
      all.some(
        ([key, value]) =>
          key.startsWith('autoBackup.') && /A second backup on the same day replaces the first\./.test(value),
      ),
    ).toBe(true);
  });
});

describe('no price or currency symbol is written into a string', () => {
  it('nothing in the Pro strings holds a currency symbol or a written price', () => {
    const priced = all.filter(([key, value]) => key.startsWith('pro.') && /[$€£¥₹]|\b(USD|INR|EUR)\b/.test(value));
    expect(priced).toEqual([]);
  });
});

describe('strings the site page and the tester script quote (change them only with those documents)', () => {
  it.each([
    ['pro.pending', 'Your payment is still clearing. Pro starts when the store confirms it.'],
    ['pro.statusPending', 'Payment still clearing'],
    ['pro.startTrial', 'Start free trial'],
    ['pro.restore', 'Restore purchases'],
    ['pro.manage', 'Manage subscription'],
  ])('%s', (key, expected) => {
    expect(text(key)).toBe(expected);
  });
  it.each(['diagnostics.email', 'recurring.title', 'accounts.add', 'autoBackup.turnOn'])('%s exists', key => {
    expect(text(key)).not.toBe('');
  });
});

// Moto walk 2026-12-22: Google Play answers a declined card with the same code as a plan it cannot
// sell, so the words must be true of both and still tell the buyer what to look at.
describe('a purchase the store did not complete', () => {
  it('names the payment method without claiming the card was declined', () => {
    expect(text('pro.purchaseUnavailable')).toMatch(/if your payment was declined, check your payment method/i);
  });
});
