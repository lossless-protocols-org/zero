import React, {memo, useCallback, useRef, useState} from 'react';
import {FlatList, StyleSheet, View, type LayoutChangeEvent, type ListViewToken} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {gs} from '../../../ui/globalStyles';

const SLIDES = [
  {id: '1', titleKey: 'carousel.slide1Title', subtitleKey: 'carousel.slide1Subtitle'},
  {id: '2', titleKey: 'carousel.slide2Title', subtitleKey: 'carousel.slide2Subtitle'},
  {id: '3', titleKey: 'carousel.slide3Title', subtitleKey: 'carousel.slide3Subtitle'},
] as const;

type Slide = (typeof SLIDES)[number];

const VIEWABILITY_CONFIG = {itemVisiblePercentThreshold: 50};

/**
 * Onboarding pager built on FlatList's native paging — no carousel library.
 * Three static slides need snapping and a dot indicator, both of which the
 * platform ScrollView already provides.
 *
 * O2 (design audit 2026-12): the slides are words only. The three pictures
 * had fixed dark fills, so in dark mode they vanished into the page. A page
 * is the pager's own width (it sits inside the screen's gutters), so each
 * snap lands on a whole slide.
 */
const CarouselComponent = () => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const [width, setWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);

  const onLayout = useCallback((e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width), []);

  // Kept in a ref: FlatList treats a changed onViewableItemsChanged identity
  // as a fatal error, so this callback must be stable for the list's lifetime.
  // RN 0.88 renamed the exported type ViewToken → ListViewToken (same shape).
  const onViewableItemsChanged = useRef(({viewableItems}: {viewableItems: Array<ListViewToken>}) => {
    const first = viewableItems[0];
    if (first?.index != null) {
      setActiveIndex(first.index);
    }
  }).current;

  const renderItem = useCallback(
    ({item}: {item: Slide}) => (
      <View style={[gs.center, {width}]}>
        <PrimaryText token="barTitle" weight="semibold" style={gs.textCenter}>
          {t(item.titleKey)}
        </PrimaryText>
        <PrimaryText token="body" color={colors.secondaryText} style={[gs.mt4, gs.textCenter]}>
          {t(item.subtitleKey)}
        </PrimaryText>
      </View>
    ),
    [width, t, colors.secondaryText],
  );

  return (
    <View onLayout={onLayout}>
      <FlatList
        data={SLIDES}
        renderItem={renderItem}
        keyExtractor={item => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialNumToRender={1}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={VIEWABILITY_CONFIG}
        getItemLayout={(_, index) => ({length: width, offset: width * index, index})}
        extraData={width}
      />
      <View style={[gs.rowCenter, gs.justifyCenter, gs.mt10]}>
        {SLIDES.map((slide, index) => {
          const isActive = index === activeIndex;
          return (
            <View
              key={slide.id}
              testID={isActive ? 'carousel-dot-active' : 'carousel-dot'}
              style={[
                gs.m3,
                gs.roundedFull,
                isActive ? styles.activeDot : styles.dot,
                // NEW-13: an inactive dot is a non-text indicator, 3:1 on the page (contrast-check pins the pair).
                {backgroundColor: isActive ? colors.primaryText : colors.inputBorder},
              ]}
            />
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  dot: {width: 6, height: 6},
  activeDot: {width: 8, height: 8},
});

export const Carousel = memo(CarouselComponent);
