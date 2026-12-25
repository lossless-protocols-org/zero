import React from 'react';
import {StyleSheet, View} from 'react-native';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Icon} from '../../../ui/atoms/Icons';
import type {IconName} from '../../../ui/atoms/IconRegistry';
import {AMOUNT_FONT_CAP} from '../../../ui/atoms/Amount';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useLargeText} from '../../../ui/hooks/useLargeText';
import {gs, SPACE} from '../../../ui/globalStyles';

interface TrendTilesProps {
  tiles: ReadonlyArray<{
    key: string;
    /** What the tile leads with: "42%", "−33%", "Lowest". */
    figure: string;
    /** A few words saying what the figure is. */
    words: string;
    /** The whole fact as a sentence, for a screen reader. */
    spoken: string;
    /** 'good' and 'bad' colour the figure; its words say the same without colour. */
    tone?: 'good' | 'bad';
    /** What the tile is about, drawn before the figure in the tile's tone (quiet without one). */
    icon: IconName;
  }>;
}

/** What stood out, as tiles two to a row: the figure first and large, then what it is. */
export const TrendTiles: React.FC<TrendTilesProps> = ({tiles}) => {
  const colors = useThemeColors();
  const largeText = useLargeText();
  return (
    <View style={[gs.row, gs.wrap, gs.gap8]}>
      {tiles.map(tile => (
        <View
          key={tile.key}
          accessible
          accessibilityLabel={tile.spoken}
          style={[
            gs.p12,
            gs.rounded12,
            largeText ? styles.tileWhole : styles.tile,
            {backgroundColor: colors.containerColor},
          ]}>
          <View style={[gs.rowCenter, styles.lead]}>
            {/* Owner walk 2026-12-12: an icon for what the tile is about, where ▲ / ▼ glyphs were. The
                tile's sentence says it all to a screen reader, so the icon is hidden from it. */}
            <View
              testID={`trend-tile-icon-${tile.key}`}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              <Icon
                name={tile.icon}
                size={ICON_SIZE}
                color={
                  tile.tone === 'good' ? colors.positive : tile.tone === 'bad' ? colors.owed : colors.secondaryText
                }
              />
            </View>
            <PrimaryText
              style={gs.flexShrink}
              token="hero"
              weight="bold"
              variant="number"
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={AMOUNT_FONT_CAP}
              color={tile.tone === 'good' ? colors.positive : tile.tone === 'bad' ? colors.owed : undefined}>
              {tile.figure}
            </PrimaryText>
          </View>
          <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt3}>
            {tile.words}
          </PrimaryText>
        </View>
      ))}
    </View>
  );
};

/** The icon beside the hero figure: the size the app's lists draw a leading glyph at. */
const ICON_SIZE = 20;

const styles = StyleSheet.create({
  lead: {gap: SPACE.sm},
  // Two to a row with the gap between them; a last odd one takes the row.
  tile: {flexBasis: '45%', flexGrow: 1},
  // TRD-026 (F78): at large text half a row split "usually" into "usual/ly"; one tile to a row there.
  tileWhole: {flexBasis: '100%', flexGrow: 1},
});
