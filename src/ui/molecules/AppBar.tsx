import React, {type ReactNode} from 'react';
import {Platform, StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {ProEntryButton} from './ProEntryButton';
import {IconButton} from '../atoms/IconButton';
import type {IconName} from '../atoms/IconRegistry';
import {PrimaryText} from '../atoms/PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {navigate} from '../../platform/navigationUtils';
import {SPACE} from '../globalStyles';

/** The bar's height on every screen and sheet (P4-H5). */
const BAR_HEIGHT = 56;
/** A 48 box around a 24 glyph hangs this far into the 16 gutter, so the glyph's edge sits on it. */
const BOX_HANG = -SPACE.md;

type AppBarProps =
  | {
      variant: 'tab';
      /** A tab's name, or its own title (Home: PeriodTitle, which carries its own role). */
      title: string | ReactNode;
      /** At most two IconButtons of the tab's own, drawn before the Settings gear AppBar adds. */
      actions?: readonly ReactNode[];
      testID?: string;
    }
  | {
      variant: 'pushed';
      title: string;
      onBack: () => void;
      /** At most one IconButton. Its 48 slot is kept when left out, so the title never moves. */
      trailing?: ReactNode;
      testID?: string;
    }
  | {
      variant: 'form';
      /**
       * The form's name: words only, so every pushed screen's bar is the same back box and title
       * (owner walk 2026-12-12). A switch between forms is the body's first row (EntryKindSwitch).
       */
      title: string;
      leading: 'close' | 'back';
      onLeading: () => void;
      testID?: string;
    }
  | {
      variant: 'sheet';
      title: string;
      /** Draws the close; a sheet that closes only by its choices leaves it out. */
      onClose?: () => void;
      /** One quiet line under the bar. */
      description?: string;
      testID?: string;
    };

/** The back glyph each platform's users know: Android's arrow, iOS's chevron (P4-H13). */
/** The platform's back glyph; onboarding's back control (O9) uses the same one. */
export const backIcon = (): IconName => (Platform.OS === 'ios' ? 'chevron-left' : 'arrow-left');

/** Android starts the title after the back box; iOS centres it between two 48 boxes (P4-H13). */
const centred = () => Platform.OS === 'ios';

const Title: React.FC<{title: string | ReactNode; token: 'screenTitle' | 'barTitle'; centre?: boolean}> = ({
  title,
  token,
  centre = false,
}) =>
  // No words, no header: a sheet of row actions with no name, a record that is gone (RecordGate).
  title === '' ? null : typeof title === 'string' ? (
    // The token caps the title at TITLE_FONT_CAP (P4-H14): a bar does not grow like content.
    <PrimaryText
      token={token}
      numberOfLines={1}
      accessibilityRole="header"
      style={centre ? styles.centredText : undefined}>
      {title}
    </PrimaryText>
  ) : (
    <View style={centre ? styles.centredNode : styles.startNode}>{title}</View>
  );

/**
 * The one bar (design audit 2026-12, D-A, D-E; B5 build spec §1). Four
 * variants: `tab` (a tab's root: the title at 24, the zero Pro entry for someone not paying, and the Settings gear),
 * `pushed` (back, the title at 17, one trailing action), `form` (close or
 * back, the title) and `sheet` (CustomBottomSheet's header: the
 * title and a close). 56 high and 8 below; the top inset is the screen's.
 * No subtitle: what a screen acts on is its first content row (ItemContext).
 *
 * Placement: inside the screen's 16 gutter, as content is. Words start on
 * the gutter; a 48 icon box hangs 12 into it, so its 24 glyph's edge sits on
 * the gutter too (the spec's "4 to the 48 boxes" from the screen's edge).
 */
export const AppBar: React.FC<AppBarProps> = props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const testID = props.testID ?? 'app-bar';

  switch (props.variant) {
    case 'tab':
      return (
        <View testID={testID} style={[styles.bar, styles.gap, styles.hangEnd]}>
          <View style={styles.fill}>
            <Title title={props.title} token="screenTitle" />
          </View>
          {props.actions?.map((action, index) => (
            // A fixed list: an action's place is its identity.
            <React.Fragment key={index}>{action}</React.Fragment>
          ))}
          {/* The quiet way to zero Pro, on every tab: drawn only for someone who could start it. */}
          <ProEntryButton />
          <IconButton
            icon="settings"
            accessibilityLabel={t('common.openSettings')}
            onPress={() => navigate('SettingsScreen')}
          />
        </View>
      );
    case 'pushed':
      return (
        <View testID={testID} style={[styles.bar, styles.gap, styles.hangBoth]}>
          <IconButton icon={backIcon()} accessibilityLabel={t('common.goBack')} onPress={props.onBack} />
          <View style={styles.fill}>
            <Title title={props.title} token="barTitle" centre={centred()} />
          </View>
          <View testID={`${testID}-trailing`} style={styles.slot}>
            {props.trailing ?? null}
          </View>
        </View>
      );
    case 'form':
      return (
        <View testID={testID} style={[styles.bar, styles.gap, styles.hangBoth]}>
          <IconButton
            icon={props.leading === 'close' ? 'x' : backIcon()}
            accessibilityLabel={props.leading === 'close' ? t('common.close') : t('common.goBack')}
            onPress={props.onLeading}
          />
          <View style={styles.fill}>
            <Title title={props.title} token="barTitle" centre={centred()} />
          </View>
          {/* Kept empty: the title is centred between two boxes on iOS. */}
          <View testID={`${testID}-trailing`} style={styles.slot} />
        </View>
      );
    case 'sheet':
      return (
        <>
          <View testID={testID} style={[styles.bar, styles.gap, props.onClose ? styles.hangEnd : styles.flush]}>
            <View style={styles.fill}>
              <Title title={props.title} token="barTitle" />
            </View>
            {props.onClose ? (
              <IconButton icon="x" accessibilityLabel={t('common.close')} onPress={props.onClose} />
            ) : null}
          </View>
          {props.description ? (
            <PrimaryText token="meta" color={colors.secondaryText} style={styles.description}>
              {props.description}
            </PrimaryText>
          ) : null}
        </>
      );
  }
};

const styles = StyleSheet.create({
  bar: {height: BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', marginBottom: SPACE.sm},
  gap: {gap: SPACE.xs},
  // Words start on the gutter; a 48 box hangs into it.
  flush: {marginLeft: 0, marginRight: 0},
  hangEnd: {marginLeft: 0, marginRight: BOX_HANG},
  hangBoth: {marginLeft: BOX_HANG, marginRight: BOX_HANG},
  fill: {flex: 1, minWidth: 0},
  slot: {width: 48, height: 48},
  centredText: {textAlign: 'center'},
  centredNode: {alignItems: 'center'},
  startNode: {alignItems: 'flex-start'},
  description: {marginBottom: SPACE.sm},
});
