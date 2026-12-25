import {TouchableOpacity, View, useWindowDimensions, type StyleProp, type ViewStyle} from 'react-native';
import React, {useCallback, memo} from 'react';
import {useTranslation} from 'react-i18next';
import {useThemeColors} from '../hooks/useThemeColors';
import {PrimaryText} from '../atoms/PrimaryText';
import {FlashList, type FlashListProps} from '@shopify/flash-list';
import {gs} from '../globalStyles';
import {useLargeText} from '../hooks/useLargeText';
import {STACK_FROM} from './Row';

interface Currency {
  code: string;
  name: string;
  symbol: string;
}

interface CurrencySymbolPickerProps {
  filteredCurrencies?: Array<Currency>;
  selectedCurrency?: Partial<Currency> | null;
  handleCurrencySelect: (currency: Currency) => void;
  /** The search typed: a search that finds nothing says so, naming it (F07, ruling C1). */
  query?: string;
  /**
   * Pass true wherever the grid is the scrolling element (the onboarding
   * screen, and the Settings sheet with the sheet's ScrollView as
   * renderScrollComponent so the drag gesture is shared). A non-scrolling
   * grid inside another ScrollView lays out all 153 cells (S6, v2.7.1).
   */
  scrollEnabled?: boolean;
  renderScrollComponent?: FlashListProps<Currency>['renderScrollComponent'];
  /**
   * Must be set on the list itself: a parent ScrollView's setting does not
   * reach this nested one, so with the keyboard open the first tap on a cell
   * would only dismiss the keyboard.
   */
  keyboardShouldPersistTaps?: FlashListProps<Currency>['keyboardShouldPersistTaps'];
  keyboardDismissMode?: FlashListProps<Currency>['keyboardDismissMode'];
  style?: StyleProp<ViewStyle>;
}

/**
 * The one currency grid, used by onboarding and the Settings sheet. The two
 * used to carry near-identical copies whose styles had drifted apart.
 */
const CurrencySymbolPickerComponent: React.FC<CurrencySymbolPickerProps> = ({
  filteredCurrencies,
  selectedCurrency,
  handleCurrencySelect,
  query = '',
  scrollEnabled = false,
  renderScrollComponent,
  keyboardShouldPersistTaps,
  keyboardDismissMode,
  style,
}) => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  // S-016: three tiles across leave a name about 100 wide; at the largest sizes every name broke
  // inside its words and was cut off. The app's two steps: two columns from 1.3× (useLargeText),
  // one currency a line from 2× (where a Row stacks too).
  const largeText = useLargeText();
  const {fontScale} = useWindowDimensions();
  const columns = !largeText ? 3 : fontScale >= STACK_FROM ? 1 : 2;

  const renderCurrencyItem = useCallback(
    ({item: currency}: {item: Currency}) => {
      const isSelected = selectedCurrency?.code === currency.code;
      return (
        <TouchableOpacity
          onPress={() => handleCurrencySelect(currency)}
          accessibilityRole="button"
          accessibilityState={{selected: isSelected}}
          accessibilityLabel={`${currency.name} (${currency.code})`}>
          <View
            style={[
              gs.flex1,
              gs.minH80,
              gs.mr6,
              gs.mt6,
              gs.rounded8,
              gs.border2,
              gs.p8,
              gs.justifyEvenly,
              {
                // X12: the one selected pair (ink fill, onInk words), as every other choice.
                backgroundColor: isSelected ? colors.primaryText : colors.controlFill,
                borderColor: isSelected ? colors.primaryText : colors.controlFill,
              },
            ]}>
            <View style={gs.rowBetweenCenter}>
              <PrimaryText token="barTitle" color={isSelected ? colors.onInk : colors.primaryText} variant="number">
                {currency.symbol}
              </PrimaryText>
              <PrimaryText token="meta" color={isSelected ? colors.onInk : colors.primaryText}>
                {currency.code}
              </PrimaryText>
            </View>
            {/* O6: a name is words, so 13 `meta` (micro is for ticks and badges), on up to three lines. */}
            <PrimaryText token="meta" color={isSelected ? colors.onInk : colors.primaryText} numberOfLines={3}>
              {currency.name}
            </PrimaryText>
          </View>
        </TouchableOpacity>
      );
    },
    [colors, selectedCurrency, handleCurrencySelect],
  );

  return (
    <View style={[gs.wFull, gs.mb10, gs.minH2, style]}>
      <FlashList
        // Made anew when the text size changes the columns: the list lays its cells out for one count.
        key={columns}
        data={filteredCurrencies}
        renderItem={renderCurrencyItem}
        numColumns={columns}
        keyExtractor={item => item.code}
        scrollEnabled={scrollEnabled}
        renderScrollComponent={renderScrollComponent}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        keyboardDismissMode={keyboardDismissMode}
        extraData={selectedCurrency?.code}
        ListEmptyComponent={
          <PrimaryText token="body" color={colors.secondaryText} style={gs.mt10}>
            {t('chooseCurrency.noMatch', {query: query.trim()})}
          </PrimaryText>
        }
      />
    </View>
  );
};

export const CurrencySymbolPicker = memo(CurrencySymbolPickerComponent);
