/**
 * S-016 (run 2026-12-25, iPhone 17 simulator, ONB-115): at the largest text size the currency grid
 * kept three columns, so in a tile 123 wide every name broke inside its words and was cut off
 * ("Ind / ian / Ru…"). The grid now gives the names room as the text grows, on the app's two
 * steps: two columns from 1.3× (useLargeText), one from 2× (Row's STACK_FROM). The grid is the
 * same one in onboarding and in Settings > Currency.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {CurrencySymbolPicker} from '../../../../src/ui/molecules/CurrencySymbolPicker';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const mockWindow = {width: 402, height: 874, scale: 3, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
// The list as plain views that say how many columns they were asked for (jest lays nothing out).
jest.mock('@shopify/flash-list', () => {
  const {View} = require('react-native');
  return {
    FlashList: ({
      data,
      renderItem,
      numColumns,
    }: {
      data: {code: string}[];
      renderItem: (info: {item: {code: string}; index: number}) => unknown;
      numColumns: number;
    }) => (
      <View testID="grid" accessibilityValue={{now: numColumns}}>
        {data.map((item, index) => (
          <View key={item.code}>{renderItem({item, index}) as React.ReactNode}</View>
        ))}
      </View>
    ),
  };
});
beforeEach(() => {
  mockWindow.fontScale = 1;
});

const CURRENCIES = [
  {code: 'INR', name: 'Indian Rupee', symbol: '₹'},
  {code: 'AFN', name: 'Afghan Afghani', symbol: '؋'},
  {code: 'ALL', name: 'Albanian Lek', symbol: 'L'},
];

const columnsAt = async (fontScale: number) => {
  mockWindow.fontScale = fontScale;
  const view = await renderWithTheme(
    <CurrencySymbolPicker filteredCurrencies={CURRENCIES} handleCurrencySelect={() => undefined} />,
  );
  const columns: unknown = screen.getByTestId('grid').props['accessibilityValue'].now;
  // Every currency is still there to pick.
  expect(screen.getByLabelText('Indian Rupee (INR)')).toBeTruthy();
  await view.unmount();
  return columns;
};

it('keeps three columns at the default size and up to large text', async () => {
  expect(await columnsAt(1)).toBe(3);
  expect(await columnsAt(1.29)).toBe(3);
});

it('has two columns from 1.3×', async () => {
  expect(await columnsAt(1.3)).toBe(2);
  expect(await columnsAt(1.99)).toBe(2);
});

it('is a list, one currency a line, from 2× (Android’s largest, iOS’s AX3 and up)', async () => {
  expect(await columnsAt(2)).toBe(1);
  expect(await columnsAt(3.1)).toBe(1);
});
