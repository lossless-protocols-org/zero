/**
 * The owner's headings (design audit 2026-12, M4): one grouping for Money and
 * Debts. A heading is one word whatever its case ("Savings", "savings"); the
 * first spelling seen is the one shown; headings keep the order they are
 * first met in, and rows keep theirs under them.
 */
import {groupByHeading} from '../../../src/domain/headings';
import {accountKindKey} from '../../../src/domain/accounts';

interface Item {
  id: string;
  kind: string;
}

const items: Item[] = [
  {id: 'a', kind: 'Savings'},
  {id: 'b', kind: 'Cards'},
  {id: 'c', kind: 'savings '},
  {id: 'd', kind: 'SAVINGS'},
  {id: 'e', kind: 'Friends'},
  {id: 'f', kind: 'cards'},
];

it('folds case into one heading, shows the first spelling, and keeps first-seen order', () => {
  const groups = groupByHeading(items, accountKindKey, item => item.kind);
  expect(groups.map(group => [group.key, group.label, group.items.map(item => item.id)])).toEqual([
    ['savings', 'Savings', ['a', 'c', 'd']],
    ['cards', 'Cards', ['b', 'f']],
    ['friends', 'Friends', ['e']],
  ]);
});

it('no items, no headings', () => {
  expect(groupByHeading([], accountKindKey, (item: Item) => item.kind)).toEqual([]);
});
