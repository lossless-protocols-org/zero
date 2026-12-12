import React, {useCallback, useMemo, useRef, memo, useEffect, useState} from 'react';
import {Pressable, View, type AccessibilityActionEvent, type GestureResponderEvent} from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import type {SwipeableMethods} from 'react-native-gesture-handler/ReanimatedSwipeable';
import {useTranslation} from 'react-i18next';
import {swipeActionsPreference} from '../../platform/swipeActions';
import {usePreference} from '../hooks/usePreference';
import {markSwipeOpen} from '../hooks/useSwipeOpen';
import {useRowActions, type RowExtraAction} from '../hooks/useRowActions';
import {SwipeAction} from './SwipeAction';
import type {IconName} from './IconRegistry';
import {gs} from '../globalStyles';

interface SwipeableRowProps {
  /** A tap opens the row's own thing (X18); a screen reader's activate does the same. */
  onPress?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Screen-reader labels; swipe is otherwise the only affordance. */
  editLabel?: string;
  deleteLabel?: string;
  /** The swipe actions' icons, when they are not edit and delete (a coming-up row: Paid, Skip). */
  editIcon?: IconName;
  deleteIcon?: IconName;
  /** Shown as the title of the long-press menu when swipe is turned off. */
  menuTitle?: string;
  /** The delete side removes data (`danger` in the menu, R6). False for a coming-up row's Skip. */
  deleteRemoves?: boolean;
  /**
   * A full swipe right runs the left action at once, no second tap (H13, D-O):
   * a coming-up row's Paid, which offers its own named undo.
   */
  editOnSwipe?: boolean;
  /** Actions besides edit and delete; see RowExtraAction. */
  extraActions?: readonly RowExtraAction[];
  /**
   * What a screen reader says for the whole row ("Lunch, ₹12, Food, 5 Oct").
   * The row is one element carrying the edit/delete actions (M29).
   */
  accessibilityLabel?: string;
  children: React.ReactNode;
  colors: {
    positive: string;
    danger: string;
    lightAccent: string;
  };
  swipeRef?: React.RefObject<SwipeableMethods | null>;
  openSwipeableRef?: React.RefObject<{close: () => void} | null>;
  /**
   * The list runs to the screen edges, so the row brings its own 16 side
   * margin. It goes on the swipe container, not the row content: the action
   * slots then start at the row's resting edge, as on a padded screen.
   */
  edgeToEdge?: boolean;
  /**
   * Identity of the row this instance shows. FlashList reuses a mounted row
   * for another item, and ReanimatedSwipeable keeps its open state across
   * prop changes, so a row left open would reappear open on a different
   * expense (S7, v2.7.1). When the key changes the row is closed.
   */
  rowKey?: string;
}

/**
 * Copies how far the row is swiped (ReanimatedSwipeable hands it only to the
 * action renderers) into a value the row's content can read (H2).
 */
/** How far a finger may move sideways and still be a tap (F73); Android's touch slop is about 8 dp. */
const DRAG_SLOP = 10;

const FollowTranslation = ({translation, into}: {translation: SharedValue<number>; into: SharedValue<number>}) => {
  useAnimatedReaction(
    () => translation.value,
    value => {
      into.value = Math.max(value, 0);
    },
  );
  return null;
};

export const SwipeableRow: React.FC<SwipeableRowProps> = memo(
  ({
    onPress,
    onEdit,
    onDelete,
    editLabel,
    deleteLabel,
    editIcon = 'pencil',
    deleteIcon = 'trash-2',
    menuTitle,
    deleteRemoves = true,
    editOnSwipe = false,
    children,
    colors,
    swipeRef,
    openSwipeableRef,
    edgeToEdge = false,
    rowKey,
    accessibilityLabel,
    extraActions,
  }) => {
    const {t} = useTranslation();
    const swipeEnabled = usePreference(swipeActionsPreference);
    const localRef = useRef<SwipeableMethods | null>(null);
    const combinedRef = swipeRef ?? localRef;
    // H13: set once an editOnSwipe row has run its action; cleared when the row has closed.
    const actedRef = useRef(false);

    // This row's identity in the open-rows set: the floating add button steps aside while it is open (HOME-1).
    const openToken = useRef({}).current;

    useEffect(() => {
      // No-op on mount (nothing is open yet); closes a recycled row.
      combinedRef.current?.close();
      markSwipeOpen(openToken, false);
      actedRef.current = false;
    }, [rowKey, combinedRef, openToken]);

    // Every row used to draw both action circles and icons while closed; on
    // Android each SVG icon is a bitmap upload, which made the first scroll
    // after a cold start ~5 % janky (2.7.1 gate, Moto). They are drawn once the
    // row starts opening, where they fade in from 0 opacity anyway.
    const [actionsArmed, setActionsArmed] = useState(false);
    const armActions = useCallback(() => setActionsArmed(true), []);

    useEffect(() => () => markSwipeOpen(openToken, false), [openToken]);
    // Swipe turned off in Settings with this row open: the row redraws without its swipe
    // container, so no close will come, and the add button would stay hidden (audit 2026-11-29).
    useEffect(() => {
      if (!swipeEnabled) {
        markSwipeOpen(openToken, false);
      }
    }, [swipeEnabled, openToken]);
    // Whether this row's actions are showing: a tap then closes it rather than opening the entry.
    const isOpenRef = useRef(false);
    const handleSwipeWillClose = useCallback(() => {
      isOpenRef.current = false;
      markSwipeOpen(openToken, false);
    }, [openToken]);

    // H13: open to the right (the left action showing) acts once, then the row closes. The
    // action stays tappable while it closes; the guard keeps that tap from paying twice.
    const runEdit = useCallback(() => {
      if (actedRef.current) {
        return;
      }
      actedRef.current = editOnSwipe;
      onEdit?.();
    }, [editOnSwipe, onEdit]);
    const handleSwipeOpen = useCallback(
      (direction: 'left' | 'right') => {
        if (!editOnSwipe || direction !== 'right') {
          return;
        }
        runEdit();
        combinedRef.current?.close();
      },
      [editOnSwipe, runEdit, combinedRef],
    );
    const handleSwipeClose = useCallback(() => {
      actedRef.current = false;
    }, []);

    const handleSwipeWillOpen = useCallback(() => {
      isOpenRef.current = true;
      setActionsArmed(true);
      markSwipeOpen(openToken, true);
      if (openSwipeableRef?.current && openSwipeableRef.current !== combinedRef.current) {
        openSwipeableRef.current.close();
      }
      if (openSwipeableRef) {
        openSwipeableRef.current = combinedRef.current;
      }
    }, [openSwipeableRef, combinedRef, openToken]);

    const {
      accessibilityActions: rowActions,
      onAccessibilityAction: onRowAction,
      openMenu,
    } = useRowActions({
      onEdit,
      onDelete,
      editLabel,
      deleteLabel,
      menuTitle,
      editIcon,
      deleteIcon,
      deleteRemoves,
      extraActions,
    });

    // F73: where the finger went down. A press that ends more than a tap's wobble away was a drag
    // (with swipe off, or across a row with no action that way): it does not open the row.
    const pressStart = useRef<{x: number; y: number} | null>(null);
    const handlePressIn = useCallback((event: GestureResponderEvent) => {
      pressStart.current = {x: event.nativeEvent.pageX, y: event.nativeEvent.pageY};
    }, []);
    const handlePress = useCallback(
      (event?: GestureResponderEvent) => {
        const start = pressStart.current;
        pressStart.current = null;
        if (start && event && Math.abs(event.nativeEvent.pageX - start.x) > DRAG_SLOP) {
          return;
        }
        if (isOpenRef.current) {
          combinedRef.current?.close();
          return;
        }
        onPress?.();
      },
      [onPress, combinedRef],
    );

    // A screen reader's double-tap on the row is its activate action: it opens the row (X18).
    const accessibilityActions = useMemo(
      () => (onPress ? [{name: 'activate'}, ...rowActions] : rowActions),
      [onPress, rowActions],
    );
    const onAccessibilityAction = useCallback(
      (event: AccessibilityActionEvent) => {
        if (event.nativeEvent.actionName === 'activate') {
          onPress?.();
          return;
        }
        onRowAction(event);
      },
      [onPress, onRowAction],
    );

    // One accessible element: actions on a non-accessible view are not
    // reachable from the VoiceOver rotor, and an ungrouped row reads as
    // separate fragments (M29).
    const content =
      accessibilityActions.length > 0 ? (
        <View
          accessible
          accessibilityRole={onPress ? 'button' : undefined}
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={rowActions.length > 0 ? t('common.rowActionsHint') : undefined}
          accessibilityActions={accessibilityActions}
          onAccessibilityAction={onAccessibilityAction}>
          {children}
        </View>
      ) : (
        children
      );

    const sideMargin = edgeToEdge ? gs.mx16 : undefined;

    // H2: a swipe right slid the whole row past its trailing edge, cutting the amount off
    // ("₹15,0"). While the left action is open the content gives up as much at its end as the
    // row moved, so it narrows in place (the title truncates) and the amount stays whole.
    const leftOpen = useSharedValue(0);
    const keepTrailingEdge = useAnimatedStyle(() => ({marginEnd: leftOpen.value}));

    if (!swipeEnabled) {
      return (
        // Touch only: assistive tech uses the row's own actions, so this wrapper
        // must not become a second, unlabelled element around it.
        <Pressable
          onPressIn={onPress ? handlePressIn : undefined}
          onPress={onPress ? handlePress : undefined}
          onLongPress={openMenu}
          delayLongPress={350}
          accessible={false}
          style={sideMargin}>
          {content}
        </Pressable>
      );
    }

    // Swipe on: edit and delete are swipes, and a long-press opens the same
    // menu as with swipe off (edit, delete, and any extra actions such as Move
    // up or Got money back). It used to open only on rows with extra actions,
    // so a refund row ignored the long-press an expense row answered (found on
    // the Moto, 2026-11-09).
    const swipeContent = (
      <Animated.View style={keepTrailingEdge}>
        <Pressable
          onPressIn={onPress ? handlePressIn : undefined}
          onPress={onPress ? handlePress : undefined}
          onLongPress={openMenu}
          delayLongPress={350}
          accessible={false}>
          {content}
        </Pressable>
      </Animated.View>
    );

    return (
      <ReanimatedSwipeable
        ref={combinedRef}
        containerStyle={sideMargin}
        renderLeftActions={
          onEdit
            ? (progress, translation, swipeableMethods) => (
                <>
                  <FollowTranslation translation={translation} into={leftOpen} />
                  <SwipeAction
                    progress={progress}
                    iconName={editIcon}
                    iconColor={colors.positive}
                    backgroundColor={colors.lightAccent}
                    side="left"
                    armed={actionsArmed}
                    accessibilityLabel={editLabel ?? t('common.edit')}
                    onPress={() => {
                      runEdit();
                      swipeableMethods.close();
                    }}
                  />
                </>
              )
            : undefined
        }
        renderRightActions={
          onDelete
            ? (progress, _translation, swipeableMethods) => (
                <SwipeAction
                  progress={progress}
                  iconName={deleteIcon}
                  iconColor={colors.danger}
                  backgroundColor={colors.lightAccent}
                  side="right"
                  armed={actionsArmed}
                  accessibilityLabel={deleteLabel ?? t('common.delete')}
                  onPress={() => {
                    onDelete();
                    swipeableMethods.close();
                  }}
                />
              )
            : undefined
        }
        onSwipeableWillOpen={handleSwipeWillOpen}
        onSwipeableOpen={handleSwipeOpen}
        onSwipeableClose={handleSwipeClose}
        onSwipeableWillClose={handleSwipeWillClose}
        onSwipeableOpenStartDrag={armActions}
        friction={2}
        overshootLeft={false}
        overshootRight={false}
        overshootFriction={8}>
        {swipeContent}
      </ReanimatedSwipeable>
    );
  },
);
