/**
 * The one currency grid (onboarding and Settings).
 * Fix run F1, F07 (A-005, A-037): a search that matched nothing drew a blank grid.
 * Owner ruling C1: 'No currency matches “{{query}}”'.
 */
import {screen} from '@testing-library/react-native';
import {CurrencySymbolPicker} from '../../../../src/ui/molecules/CurrencySymbolPicker';
import {renderWithTheme} from '../../../harness/render';
import {setMockTranslations} from '../../../harness/mocks/reactI18next';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const RUPEE = {code: 'INR', name: 'Indian Rupee', symbol: '₹'};

beforeEach(() => setMockTranslations({'chooseCurrency.noMatch': 'noMatch “{{query}}”'}));
afterEach(() => setMockTranslations({}));

it('says no currency matches when the search finds none', async () => {
  await renderWithTheme(
    <CurrencySymbolPicker filteredCurrencies={[]} query="zzzz" handleCurrencySelect={() => undefined} />,
  );
  expect(screen.getByText('noMatch “zzzz”')).toBeTruthy();
});

it('shows the currencies and no such line when the search finds some', async () => {
  await renderWithTheme(
    <CurrencySymbolPicker filteredCurrencies={[RUPEE]} query="rup" handleCurrencySelect={() => undefined} />,
  );
  expect(screen.getByLabelText('Indian Rupee (INR)')).toBeTruthy();
  expect(screen.queryByText(/noMatch/)).toBeNull();
});
