/**
 * CustomBottomSheet — themed wrapper around react-native-actions-sheet.
 *
 * ## Scrollable content inside sheets
 *
 * The sheet's drag-to-dismiss gesture conflicts with inner ScrollView /
 * FlashList scroll gestures. Without coordination the user either can't
 * scroll the list or can't swipe the sheet away.
 *
 * ### For ScrollView / FlatList
 * Import `ScrollView` or `FlatList` from `react-native-actions-sheet`:
 * ```ts
 * import {ScrollView} from 'react-native-actions-sheet';
 * <ScrollView>...</ScrollView>
 * ```
 *
 * ### For FlashList
 * Pass the library's `ScrollView` as the scroll component:
 * ```ts
 * import {ScrollView as SheetScrollView} from 'react-native-actions-sheet';
 * import {FlashList} from '@shopify/flash-list';
 *
 * <FlashList renderScrollComponent={SheetScrollView} data={items} ... />
 * ```
 *
 * This works on both iOS and Android. See `IconPickerSheet.tsx` for a
 * complete reference.
 */

import React, {useCallback, useMemo, ReactNode} from 'react';
import {View, ViewStyle, StyleProp} from 'react-native';
import ActionSheet, {SheetManager} from 'react-native-actions-sheet';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {markSheetShown} from '../hooks/useSheetShown';
import {useThemeColors} from '../hooks/useThemeColors';
import {AppBar} from './AppBar';
import {gs} from '../globalStyles';

/** The sheet's bar (AppBar `sheet`, P4-H12): a title and, when asked, a close. */
interface CustomBottomSheetHeader {
  title?: string;
  showCloseButton?: boolean;
  onClosePress?: () => void;
}

interface CustomBottomSheetProps {
  sheetId: string;
  children: ReactNode;
  header?: CustomBottomSheetHeader | null;
  showIndicator?: boolean;
  gestureEnabled?: boolean;
  closeOnTouchBackdrop?: boolean;
  overlayOpacity?: number;
  useBottomSafeAreaPadding?: boolean;
  animated?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  indicatorStyle?: StyleProp<ViewStyle>;
  onOpen?: () => void;
  onClose?: () => void;
}

function CustomBottomSheetComponent({
  sheetId,
  children,
  header,
  showIndicator = true,
  gestureEnabled = true,
  closeOnTouchBackdrop = true,
  overlayOpacity = 0.5,
  useBottomSafeAreaPadding = true,
  animated = true,
  containerStyle,
  indicatorStyle,
  onOpen,
  onClose,
}: Readonly<CustomBottomSheetProps>) {
  const colors = useThemeColors();
  const safeAreaInsets = useSafeAreaInsets();

  const containerStyles = useMemo(() => {
    return [
      gs.roundedTop24,
      gs.pt8,
      {
        backgroundColor: colors.containerColor,
        paddingBottom: useBottomSafeAreaPadding ? 16 : 0,
        // Landscape, edge-to-edge: the navigation bar sits over one side of the
        // sheet and swallowed taps on the close button. Pad by the inset.
        paddingLeft: safeAreaInsets.left,
        paddingRight: safeAreaInsets.right,
      },
      containerStyle,
    ];
  }, [colors.containerColor, useBottomSafeAreaPadding, containerStyle, safeAreaInsets.left, safeAreaInsets.right]);

  const indicatorStyles = useMemo(() => {
    return [gs.w40, gs.h4, gs.rounded2, {backgroundColor: colors.secondaryText}, indicatorStyle];
  }, [colors.secondaryText, indicatorStyle]);

  // G-08: what zero says unasked waits while a sheet is up (useSheetShown). The library's onClose
  // comes once the sheet's Modal is gone (iOS), so nothing is presented over a sheet going away.
  const handleOpen = useCallback(() => {
    markSheetShown(sheetId, true);
    onOpen?.();
  }, [onOpen, sheetId]);

  const handleClose = useCallback(() => {
    markSheetShown(sheetId, false);
    onClose?.();
  }, [onClose, sheetId]);

  const handleClosePress = useCallback(() => {
    if (header?.onClosePress) {
      header.onClosePress();
    } else {
      void SheetManager.hide(sheetId);
    }
  }, [header, sheetId]);

  const renderHeader = useMemo(() => {
    if (!header) {
      return header === null ? null : undefined;
    }
    return (
      <>
        {showIndicator && (
          <View style={[gs.itemsCenter, gs.py8]}>
            <View style={indicatorStyles} />
          </View>
        )}
        {/* The sheet has no gutter of its own: the bar sits in one, as on a screen. */}
        <View style={gs.px16}>
          <AppBar
            variant="sheet"
            title={header.title ?? ''}
            onClose={header.showCloseButton ? handleClosePress : undefined}
          />
        </View>
      </>
    );
  }, [header, handleClosePress, showIndicator, indicatorStyles]);

  return (
    <ActionSheet
      id={sheetId}
      isModal={true}
      gestureEnabled={gestureEnabled}
      closeOnTouchBackdrop={closeOnTouchBackdrop}
      overlayColor="black"
      defaultOverlayOpacity={overlayOpacity}
      useBottomSafeAreaPadding={useBottomSafeAreaPadding}
      animated={animated}
      containerStyle={containerStyles}
      indicatorStyle={!header && showIndicator ? indicatorStyles : gs.size0}
      headerAlwaysVisible={!!header}
      CustomHeaderComponent={renderHeader}
      onOpen={handleOpen}
      onClose={handleClose}
      enableGesturesInScrollView={true}
      drawUnderStatusBar={true}
      safeAreaInsets={safeAreaInsets}
      keyboardHandlerEnabled={true}>
      {children}
    </ActionSheet>
  );
}

export const CustomBottomSheet = React.memo(CustomBottomSheetComponent);
