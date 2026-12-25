import React, {useContext} from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
  type AccessibilityRole,
  type AccessibilityState,
} from 'react-native';
import {Icon} from '../atoms/Icons';
import {PrimaryText} from '../atoms/PrimaryText';
import {Amount} from '../atoms/Amount';
import {useThemeColors} from '../hooks/useThemeColors';
import {useLargeText} from '../hooks/useLargeText';
import {hexToRgba} from '../colorUtils';
import {RADIUS, SPACE, gs} from '../globalStyles';
import type {IconName} from '../atoms/IconRegistry';
import {RowInsetContext} from '../rowInset';
import {Hatch, PLANNED_HATCH_INK, PLANNED_HATCH_OPACITY, PLANNED_TINT_OPACITY} from '../atoms/Hatch';

export interface RowProps {
  /** Something else in the tile's place (a date tile). Wins over the icons. */
  tile?: React.ReactNode;
  /** An icon written in code. */
  icon?: IconName;
  /** An icon name from data (a category's, an account's). */
  dynamicIcon?: string;
  /** The thing's own colour (a category's, an account's): the tile is tinted with it at 0.12 and the glyph drawn in it. */
  tint?: string;
  title: string;
  /** The title's own colour (a destructive Settings row); the text colour when left out. */
  titleColor?: string;
  /** A small mark after the title (the repeat glyph of an entry a rule made). */
  titleAccessory?: React.ReactNode;
  /**
   * A quiet line; the full text is also in the row's label. Below 1.3×: one line in a card (every card
   * in a list is one height, 52; owner walk 2026-12-12), two in a grouped row. From 1.3× all of it (F110, F27).
   */
  subtitle?: string;
  /** The line is an instruction that must be read to the end (B-32): it wraps in full at every size. */
  subtitleWraps?: boolean;
  /** A money figure at the end, in the app's amount style. */
  amount?: string;
  amountColor?: string;
  /** A small line under the amount ("₹40 back"). */
  amountNote?: string;
  amountNoteColor?: string;
  /** A quiet value at the end ("14 days"). */
  value?: string;
  /** A control at the end (a switch, a radio, a chip). */
  trailing?: React.ReactNode;
  /** Shown by default on a pressable row with no control of its own. */
  chevron?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  /** 52 dp minimum; 48 when compact (owner walk 2026-12-12: was 56). Both at least the 48 touch target. */
  density?: 'regular' | 'compact';
  /** grouped: no background (ListSection draws the card and dividers); card: its own card with an 8 gap below. */
  container?: 'grouped' | 'card';
  /**
   * A card's 8 gap below it. False inside a SwipeableRow: the gap then goes
   * outside the swipe container (ROW_CARD_GAP), so the action circles centre
   * on the card, not on the card and its gap.
   */
  gapBelow?: boolean;
  /**
   * planned: a bill or plan not yet happened (Coming up, Home's bills still to come). The card wears
   * the budget meter's hatch, low contrast; shape, height, gap and words stay the same (owner walk
   * 2026-12-12). Never for a real entry.
   */
  appearance?: 'default' | 'planned';
  /** A row that is there but not live (a paused rule). */
  dimmed?: boolean;
  /** Pressable but not now: dimmed, and said as disabled. */
  disabled?: boolean;
  /**
   * False when a parent is the accessible element (a SwipeableRow carries the
   * row's label and actions), so the row is not a second element inside it.
   */
  accessible?: boolean;
  accessibilityLabel?: string;
  /** What pressing it does, when the label alone does not say ("Plans, not in any total"). */
  accessibilityHint?: string;
  /** Defaults to button when pressable. A ToggleRow is a switch, a RadioRow a radio. */
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  accessibilityActions?: readonly AccessibilityActionInfo[];
  onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
  testID?: string;
}

const TILE_TINT_ALPHA = 0.12;

/**
 * E-11: from 2× (Android's largest, iOS's AX3 and up) the tile and the end of the row (chevron,
 * control) take a line of their own above the words, so the title has the full width and a word
 * is not broken inside itself ("Restore purchase|s" beside a tile and a chevron at AX5).
 */
export const STACK_FROM = 2;

/** The gap under a card row; a swiped card row's wrapper takes it (see `gapBelow`). 6, was 8 (owner walk 2026-12-12). */
const ROW_CARD_GAP = 6;

/** The row's 36 tile (B1 §E), shared with ItemContext so the tile rule lives in one place. */
export const RowTile: React.FC<Pick<RowProps, 'icon' | 'dynamicIcon' | 'tint' | 'tile'>> = ({
  icon,
  dynamicIcon,
  tint,
  tile,
}) => {
  const colors = useThemeColors();
  if (tile) {
    return <>{tile}</>;
  }
  if (!icon && dynamicIcon === undefined) {
    return null;
  }
  // One tile rule (B1 §E): the thing's colour at 0.12 behind its glyph, else the quiet control fill.
  const glyph = tint || colors.secondaryText;
  const background = tint ? hexToRgba(tint, TILE_TINT_ALPHA) : colors.controlFill;
  return (
    <View testID="row-tile" style={[styles.tile, {backgroundColor: background}]}>
      {icon ? (
        <Icon name={icon} size={20} color={glyph} />
      ) : (
        <Icon dynamicName={dynamicIcon || 'circle-dot'} size={20} color={glyph} />
      )}
    </View>
  );
};

/**
 * The one list row (design audit 2026-12, X13, B1 spec §E): a tile, a title
 * with a quiet line under it, and at the end an amount, a value or a
 * control. Every list in zero draws its rows with it, grouped in a
 * ListSection card or as cards of their own.
 */
const RowView: React.FC<RowProps> = ({
  tile,
  icon,
  dynamicIcon,
  tint,
  title,
  titleColor,
  titleAccessory,
  subtitle,
  subtitleWraps = false,
  amount,
  amountColor,
  amountNote,
  amountNoteColor,
  value,
  trailing,
  chevron,
  onPress,
  onLongPress,
  density = 'regular',
  container = 'grouped',
  gapBelow = true,
  appearance = 'default',
  dimmed = false,
  disabled = false,
  accessible = true,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole,
  accessibilityState,
  accessibilityActions,
  onAccessibilityAction,
  testID,
}) => {
  const colors = useThemeColors();
  // P4-C4 and the M1/H1 rule: from 1.3× the subtitle takes two lines and the amount goes under the title.
  const largeText = useLargeText();
  // Only with large text on (one switch with useLargeText, which some screens' tests set by hand).
  const {fontScale} = useWindowDimensions();
  const stacked = largeText && fontScale >= STACK_FROM;
  const pressable = Boolean(onPress || onLongPress);
  const isCard = container === 'card';
  // Owner walk 2026-12-12 (device feedback): every card is one height at the default size, so its
  // title and its line are one line each, ending in "…" (the label keeps the whole text). A grouped
  // row takes two (F155, F110). From 1.3× every row wraps in full and grows.
  const textLines = largeText ? undefined : isCard ? 1 : 2;
  const showChevron = chevron ?? (Boolean(onPress) && !trailing);
  const label = accessibilityLabel ?? [title, subtitle, value, amount].filter(Boolean).join(', ');

  const amountBlock = amount ? (
    <View style={[styles.amount, largeText ? gs.itemsStart : gs.itemsEnd]}>
      <Amount token="body" weight="semibold" color={amountColor}>
        {amount}
      </Amount>
      {amountNote ? (
        <PrimaryText
          token="meta"
          variant="number"
          color={amountNoteColor ?? colors.secondaryText}
          // F99: under the title at large text there is room for the whole note ("₹50 refunded").
          numberOfLines={largeText ? undefined : 1}>
          {amountNote}
        </PrimaryText>
      ) : null}
    </View>
  ) : null;

  // A value is most often a figure ("₹4,000", "14 days"): it keeps the number face (P4-F1). At large
  // text it goes under the title as the amount does (F27: beside it, "Change" squeezed "Folder" to
  // one letter per line).
  const valueText = value ? (
    <PrimaryText token="meta" variant="number" color={colors.secondaryText} numberOfLines={largeText ? undefined : 1}>
      {value}
    </PrimaryText>
  ) : null;

  // A card's rows are inset; a form's are flush with its fields (owner walk 2026-12-12).
  const inset = useContext(RowInsetContext) || isCard;
  const tileNode = <RowTile icon={icon} dynamicIcon={dynamicIcon} tint={tint} tile={tile} />;
  const hasTile = Boolean(tile) || Boolean(icon) || dynamicIcon !== undefined;
  const endNode = (
    <>
      {trailing ?? null}
      {showChevron ? (
        <View testID="row-chevron">
          <Icon name="chevron-right" size={16} color={colors.secondaryText} />
        </View>
      ) : null}
    </>
  );
  const hasEnd = Boolean(trailing) || showChevron;
  const words = (
    // Keyed by the layout (S-010): made anew when the row goes between stacked and one line. Kept, the
    // box carried its stacked flex basis (its height) into the line, where Yoga does not replace it
    // with `flex: 1`'s zero, and it pushed the value and the chevron off the card.
    <View key={stacked ? 'stacked' : 'line'} style={[stacked ? null : gs.flex1, styles.texts]}>
      {/* Stacked, a tag goes under the title: beside it, it squeezed "Electricity bill" to "Electr / icity" (E-11, W11). */}
      <View testID="row-title-line" style={[stacked ? styles.titleLineStacked : gs.rowCenter, styles.titleLine]}>
        <PrimaryText
          token="body"
          weight="medium"
          color={titleColor}
          // M1 (verify 2026-12-06): at large text the title wraps instead of being cut; at the
          // default size it takes a second line before it cuts (F155: "You lent ₹500 · from Bank A").
          numberOfLines={textLines}
          style={titleAccessory && !stacked ? gs.flexShrink : undefined}>
          {title}
        </PrimaryText>
        {titleAccessory ?? null}
      </View>
      {subtitle ? (
        <PrimaryText token="meta" color={colors.secondaryText} numberOfLines={subtitleWraps ? undefined : textLines}>
          {subtitle}
        </PrimaryText>
      ) : null}
      {largeText && amountBlock ? <View testID="row-amount-under">{amountBlock}</View> : null}
      {largeText && valueText ? <View testID="row-value-under">{valueText}</View> : null}
    </View>
  );
  const body = (
    <View
      testID={testID ? `${testID}-body` : 'row-body'}
      style={[
        styles.body,
        stacked ? styles.stacked : null,
        inset ? styles.inset : null,
        density === 'compact' ? styles.compact : styles.regular,
        (dimmed || disabled) && gs.dimmed,
      ]}>
      {stacked ? (
        <>
          {hasTile || hasEnd ? (
            <View testID="row-lead" style={[gs.rowCenter, styles.lead]}>
              {tileNode}
              <View style={gs.flex1} />
              {endNode}
            </View>
          ) : null}
          {words}
        </>
      ) : (
        <>
          {tileNode}
          {words}
          {!largeText && amountBlock ? <View testID="row-amount-end">{amountBlock}</View> : null}
          {!largeText && valueText ? <View testID="row-value-end">{valueText}</View> : null}
          {endNode}
        </>
      )}
    </View>
  );

  const frame = [
    isCard && styles.card,
    isCard && gapBelow && styles.cardGap,
    isCard && {backgroundColor: colors.containerColor},
  ];

  // Behind the words: the first child, so the row's tile and text draw over it.
  const hatch =
    appearance === 'planned' ? (
      // The row's own colour (its tile's), faint; without one, the neutral divider hatch.
      <Hatch
        color={tint || colors[PLANNED_HATCH_INK]}
        opacity={tint ? PLANNED_TINT_OPACITY : PLANNED_HATCH_OPACITY}
        testID="row-hatch"
      />
    ) : null;

  if (!pressable) {
    return (
      <View
        accessible={accessible}
        accessibilityLabel={accessible ? label : undefined}
        accessibilityHint={accessible ? accessibilityHint : undefined}
        accessibilityRole={accessible ? accessibilityRole : undefined}
        accessibilityState={accessible ? accessibilityState : undefined}
        accessibilityActions={accessible ? accessibilityActions : undefined}
        onAccessibilityAction={accessible ? onAccessibilityAction : undefined}
        testID={testID}
        style={frame}>
        {hatch}
        {body}
      </View>
    );
  }
  return (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      activeOpacity={0.6}
      disabled={disabled}
      accessible={accessible}
      accessibilityRole={accessible ? (accessibilityRole ?? 'button') : undefined}
      accessibilityLabel={accessible ? label : undefined}
      accessibilityHint={accessible ? accessibilityHint : undefined}
      accessibilityState={accessible ? {...accessibilityState, ...(disabled ? {disabled} : null)} : undefined}
      accessibilityActions={accessible ? accessibilityActions : undefined}
      onAccessibilityAction={accessible ? onAccessibilityAction : undefined}
      testID={testID}
      style={frame}>
      {hatch}
      {body}
    </TouchableOpacity>
  );
};

export const Row = React.memo(RowView);

const styles = StyleSheet.create({
  body: {
    flexDirection: 'row',
    alignItems: 'center',
    // 6, was 8 (owner walk 2026-12-12): a row with a subtitle (20 + 2 + 18) comes to 52, the minimum.
    paddingVertical: 6,
    gap: SPACE.md,
  },
  // minHeight only, never a fixed height (M30): the row grows with the text.
  regular: {minHeight: 52},
  compact: {minHeight: 48},
  tile: {width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center'},
  // In a card only: in a form the row's words start on the fields' edge (RowInsetContext).
  inset: {paddingHorizontal: SPACE.lg},
  // From 2×: the tile and the end on one line, the words under them across the full width.
  stacked: {flexDirection: 'column', alignItems: 'stretch', gap: SPACE.xs},
  lead: {gap: SPACE.md},
  texts: {gap: 2},
  titleLine: {gap: 6},
  titleLineStacked: {flexDirection: 'column', alignItems: 'flex-start'},
  // The amount never shrinks (H2): the title gives way.
  amount: {flexShrink: 0},
  card: {borderRadius: RADIUS.md, overflow: 'hidden'},
  cardGap: {marginBottom: ROW_CARD_GAP},
});

/**
 * The gap under a card row that sits in a SwipeableRow (`gapBelow={false}`): the swipe's wrapper
 * takes it, so every swiped list (spending, money in, refunds, categories, accounts) spaces its
 * cards as Row spaces its own.
 */
export const rowCardGap = styles.cardGap;
