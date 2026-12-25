import React, {useCallback} from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {goBack} from '../../../../platform/navigationUtils';
import {Icon} from '../../../../ui/atoms/Icons';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {gs} from '../../../../ui/globalStyles';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {shippedHighlights} from '../../highlights';

/**
 * "What's new in 3.0" (owner decision 14): one screen, shown once to an
 * install that updated from before 3.0, and never to a new one.
 *
 * In reading order (owner 2026-12-25, the screen rebuilt): what stays free,
 * then what moved for everyone, then zero Pro as its own block, by the names
 * of what this build really has (the upgrade sheet's list), and last where Pro
 * is found afterwards: the Settings row and the icon in Home's bar, the same
 * mark this screen carries. No price here: the sheet has the store's own.
 */
export const WhatsNewScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const done = useCallback(() => goBack(), []);
  const seePro = useCallback(() => {
    goBack();
    void SheetManager.show('upgrade-sheet');
  }, []);
  const highlights = shippedHighlights();

  return (
    <PrimaryView colors={colors}>
      {/* Scrolls: at the largest text on a small phone the words are taller than the screen (B121).
          Centred while they fit; the two buttons stay under them. */}
      <ScrollView
        testID="whats-new-body"
        style={gs.flex1}
        contentContainerStyle={[gs.flexGrow, gs.justifyCenter, gs.gap16, gs.py12]}
        showsVerticalScrollIndicator={false}>
        <View style={[gs.center, styles.mark, {backgroundColor: colors.containerColor}]}>
          <Icon name="sparkles" size={28} color={colors.positive} />
        </View>
        <View style={gs.gap8}>
          <PrimaryText token="screenTitle" weight="semibold" accessibilityRole="header">
            {t('pro.whatsNewTitle')}
          </PrimaryText>
          <PrimaryText token="body">{t('pro.whatsNewFree')}</PrimaryText>
        </View>
        {/* E-04: a 2.8 user finds the fourth tab renamed and the income list gone from it; say where they went. */}
        <View style={[gs.row, gs.gap12, styles.inset]}>
          <View style={styles.glyph}>
            <Icon name="arrow-left-right" size={18} color={colors.secondaryText} />
          </View>
          <PrimaryText token="body" style={gs.flex1}>
            {t('pro.whatsNewMoved')}
          </PrimaryText>
        </View>
        <View
          testID="whats-new-pro"
          style={[
            gs.rounded12,
            gs.p14,
            gs.gap8,
            styles.block,
            {backgroundColor: colors.containerColor, borderColor: colors.divider},
          ]}>
          <PrimaryText token="body" weight="semibold">
            {t('pro.whatsNewPro')}
          </PrimaryText>
          {/* Each feature by its name; what it does is in its spoken label (as on the sheet, P5-U1). */}
          {highlights.map(({icon, key, more}) => (
            <View key={key} style={[gs.row, gs.gap12]} accessible accessibilityLabel={[t(key), t(more)].join('. ')}>
              <View style={styles.glyph}>
                <Icon name={icon} size={18} color={colors.positive} />
              </View>
              <PrimaryText token="body" style={gs.flex1}>
                {t(key)}
              </PrimaryText>
            </View>
          ))}
        </View>
        <PrimaryText token="meta" color={colors.secondaryText}>
          {t('pro.whatsNewWhere')}
        </PrimaryText>
      </ScrollView>
      <View style={[gs.gap8, gs.mb20]}>
        <PrimaryButton onPress={seePro} colors={colors} buttonTitle={t('pro.whatsNewSee')} />
        <PrimaryButton onPress={done} colors={colors} buttonTitle={t('pro.whatsNewDone')} variant="ghost" />
      </View>
    </PrimaryView>
  );
};

const styles = StyleSheet.create({
  // The mark: a 56 disc at the start of the column, where the words start.
  mark: {width: 56, height: 56, borderRadius: 28, alignSelf: 'flex-start'},
  // The row above the block starts where the block's rows start (the block pads by 14), so every
  // glyph on the screen is in one column.
  inset: {paddingHorizontal: 14},
  // A hairline edge: in dark the block's fill is close to the screen's.
  block: {borderWidth: StyleSheet.hairlineWidth},
  // A glyph's box is one body line high (typeScale body: 20), so it sits on the first line of its words.
  glyph: {height: 20, justifyContent: 'center'},
});
