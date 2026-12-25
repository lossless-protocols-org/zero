import React, {useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode} from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {RowInsetContext} from '../rowInset';
import {MIN_TOUCH, SPACE, gs} from '../globalStyles';

interface FormScrollProps {
  children: ReactNode;
  /** Style of the content (e.g. justify the button to the bottom). */
  contentStyle?: StyleProp<ViewStyle>;
  /**
   * Pinned under the form, above the keyboard: the form's primary button
   * ("Add ₹130", D-G). It never scrolls away.
   */
  footer?: ReactNode;
  /**
   * A block under a field that must stay in sight while a field has the keyboard: a button of the
   * body that acts on the field, where the pinned footer is another button (S-012: "Open backup"
   * under the Passphrase field, above a disabled Continue). Not drawn, it counts for nothing.
   */
  keepInSight?: React.RefObject<React.ComponentRef<typeof View> | null>;
  ref?: React.Ref<FormScrollHandle>;
}

/** What a form can ask of its body. */
export interface FormScrollHandle {
  /**
   * Brings a block of the form into view, its top just under the top edge
   * (F7: the category chips after the last text field; F5: a missing
   * category). A block not drawn is ignored.
   */
  scrollTo: (block: React.RefObject<React.ComponentRef<typeof View> | null>) => void;
}

/** Room left above a block scrolled to, so its label still shows. */
const ABOVE_BLOCK = SPACE.sm;

/**
 * Room kept under the focused field: the calculator keys (a 48 key and 6 above
 * and below), or the field's error line. A landscape keyboard leaves about
 * 110 dp, so the result line under the keys may need a small scroll; the field
 * and its keys never do. It grows with the text size (F05: at 2.0 the error
 * under a name field stayed under Continue).
 */
const BELOW_FOCUSED = MIN_TOUCH + 12;

/** Room under a block kept in sight (`keepInSight`), so it does not touch the footer. */
const BELOW_KEPT = SPACE.sm;

/**
 * E-11-RULE-019: the share of the window a pinned footer may take. Past it (the largest text
 * sizes: "Add a name." over a three-line "Add recurring entry" took over a third at AX5, and the
 * Name field above it was left a sliver at the strip's foot) the footer ends the form and
 * scrolls with it, so the fields get the screen. It is pinned again only once it is well under
 * that (FOOTER_PIN_SHARE): a reason line that comes and goes as the user types must not make the
 * button hop between the two places.
 */
const FOOTER_SCROLL_SHARE = 0.2;
const FOOTER_PIN_SHARE = 0.15;

/**
 * The body of a form screen (2.8). It is at least the screen's height, so a
 * form that fits keeps its layout (a list that fills the space, a button at
 * the bottom), and it grows with its content and scrolls when that is
 * taller: in landscape (a phone is about 380 dp tall), at the largest text
 * sizes, or with a long restore summary. Holding it to exactly the screen's
 * height in portrait left Continue below the screen with no way to reach it
 * (iOS walk 2026-11-29, IOS-1).
 *
 * Android draws edge to edge: the keyboard covers the window instead of
 * resizing it. While it is up, the content gets that much room at the end and
 * the focused field is scrolled above it, with room for the calculator keys
 * under it (amount fields switch off Android's full-screen landscape keyboard
 * when the calculator is on, so the keys stay reachable). On iOS a form with a
 * pinned footer is lifted by its KeyboardAvoidingView and reveals the field the
 * same way (F95a); one without a footer leaves it to iOS's own insets.
 *
 * Same element tree in both orientations: rotating never remounts the form,
 * so a half-typed sum survives.
 */
export const FormScroll: React.FC<FormScrollProps> = ({children, contentStyle, footer, keepInSight, ref}) => {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const contentRef = useRef<React.ComponentRef<typeof View>>(null);
  const offset = useRef(0);
  const [viewport, setViewport] = useState(0);
  const [keyboard, setKeyboard] = useState(0);
  const {width, height, fontScale} = useWindowDimensions();
  const landscape = width > height;
  // A boolean, not the element: the keyboard listeners must not resubscribe on every render.
  const pinned = footer !== undefined && footer !== null;
  const [footerHeight, setFooterHeight] = useState(0);
  const [footerTall, setFooterTall] = useState(false);
  const onFooterLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const h = e.nativeEvent.layout.height;
      setFooterHeight(h);
      setFooterTall(tall => (tall ? h >= height * FOOTER_PIN_SHARE : h > height * FOOTER_SCROLL_SHARE));
    },
    [height],
  );
  // Too tall to pin: drawn at the end of the scrolling content instead. Only the footer moves; the fields above it never remount.
  const footerScrolls = pinned && footerTall;
  // Who keeps the focused field in view: FormScroll on Android (edge to edge) and on iOS with a pinned
  // footer (F95a: the frame's KeyboardAvoidingView lifts it, so the ScrollView must not add its own
  // keyboard inset too); iOS's own keyboard insets on a form with no footer.
  const revealsItself = Platform.OS === 'android' || pinned;

  const onLayout = useCallback((e: LayoutChangeEvent) => setViewport(e.nativeEvent.layout.height), []);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      scrollTo: block => {
        const content = contentRef.current;
        if (!block.current || !content) {
          return;
        }
        block.current.measureLayout(
          content,
          (_x, y) => scrollRef.current?.scrollTo({y: Math.max(0, y - ABOVE_BLOCK), animated: true}),
          () => undefined,
        );
      },
    }),
    [],
  );

  /** Scrolls the focused field (and what sits under it) into the part the keyboard leaves. */
  const revealFocused = useCallback(
    (keyboardHeight: number) => {
      const focused = TextInput.State.currentlyFocusedInput();
      const content = contentRef.current;
      if (!focused || !content || viewport === 0) {
        return;
      }
      focused.measureLayout(
        content,
        (_x, y, _w, h) => {
          // With a footer the whole frame is lifted above the keyboard, so the scroll already ends at it.
          const visible = pinned ? viewport : viewport - keyboardHeight;
          const fieldBottom = y + h + BELOW_FOCUSED * Math.max(1, fontScale);
          const reveal = (bottom: number) => {
            if (bottom > offset.current + visible) {
              scrollRef.current?.scrollTo({y: Math.max(0, bottom - visible), animated: true});
            } else if (y < offset.current && (bottom === fieldBottom || bottom <= y - 8 + visible)) {
              scrollRef.current?.scrollTo({y: Math.max(0, y - 8), animated: true});
            }
          };
          const kept = keepInSight?.current;
          if (!kept) {
            reveal(fieldBottom);
            return;
          }
          // S-012: the kept block's foot counts too. Where the two cannot both fit (a small phone at
          // the largest text) the block wins: the field's top may leave, and is not pulled back, since
          // that would put the button under the footer again.
          kept.measureLayout(
            content,
            (_bx, by, _bw, bh) => reveal(Math.max(fieldBottom, by + bh + BELOW_KEPT)),
            () => reveal(fieldBottom),
          );
        },
        () => undefined,
      );
    },
    [viewport, pinned, fontScale, keepInSight],
  );

  useEffect(() => {
    if (!revealsItself) {
      return undefined;
    }
    const show = Keyboard.addListener('keyboardDidShow', e => {
      const h = e.endCoordinates.height;
      setKeyboard(h);
      // After the padding has been laid out, so the scroll has room to move.
      requestAnimationFrame(() => revealFocused(h));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [revealFocused, revealsItself]);

  // A rotation with the keyboard up: the keyboard can report its new height
  // before the form has its new size, so the field was revealed against the
  // old one, and in portrait it sat above the top of the screen with only
  // its keys showing (found on the Moto, 2026-11-09). Reveal it again once
  // the new size is laid out.
  const keyboardRef = useRef(keyboard);
  keyboardRef.current = keyboard;
  useEffect(() => {
    if (!revealsItself || keyboardRef.current === 0) {
      return undefined;
    }
    const frame = requestAnimationFrame(() => revealFocused(keyboardRef.current));
    return () => cancelAnimationFrame(frame);
  }, [viewport, landscape, revealFocused, revealsItself]);

  // F05: an error line that appears under the field while typing grows the content after the
  // keyboard's reveal has run; reveal again so it is not left under the footer.
  const onContentSizeChange = useCallback(() => {
    if (revealsItself && keyboardRef.current > 0) {
      requestAnimationFrame(() => revealFocused(keyboardRef.current));
    }
  }, [revealsItself, revealFocused]);

  // Before the first layout the height is unknown: fill the screen as before.
  // A footer that scrolls ends the content: the two together fill the screen, so a short form keeps its button at the foot.
  const sized =
    viewport === 0 ? gs.flex1 : {minHeight: footerScrolls ? Math.max(0, viewport - footerHeight) : viewport};

  // Android: the keyboard's room goes under the content, or with a footer under the whole frame.
  const contentLift = pinned ? 0 : keyboard;
  const frameLift = Platform.OS === 'android' ? keyboard : 0;

  const footerView = (
    <View testID="form-footer" style={styles.footer} onLayout={onFooterLayout}>
      {footer}
    </View>
  );

  const scroll = (
    <ScrollView
      ref={scrollRef}
      style={gs.flex1}
      onLayout={onLayout}
      onScroll={onScroll}
      onContentSizeChange={onContentSizeChange}
      scrollEventThrottle={16}
      contentContainerStyle={[styles.grow, {paddingBottom: contentLift}]}
      // A form that fits does not move: no rubber band on a screen with nothing to scroll.
      alwaysBounceVertical={false}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets={!revealsItself}
      showsVerticalScrollIndicator={false}>
      <View ref={contentRef} style={[sized, contentStyle]}>
        {/* No card here: a switch row starts on the fields' edge, as the labels do (RowInsetContext). */}
        <RowInsetContext.Provider value={false}>{children}</RowInsetContext.Provider>
      </View>
      {footerScrolls ? footerView : null}
    </ScrollView>
  );

  if (!pinned) {
    return scroll;
  }
  // The footer rides above the keyboard: on Android by the height the keyboard reports (it draws
  // over the window, edge to edge); on iOS by KeyboardAvoidingView, which measures the overlap
  // against this frame, so the home-indicator padding below it is not counted twice.
  return (
    <KeyboardAvoidingView
      testID="form-frame"
      style={[gs.flex1, {paddingBottom: frameLift}]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      enabled={Platform.OS === 'ios'}>
      {scroll}
      {footerScrolls ? null : footerView}
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({grow: {flexGrow: 1}, footer: {paddingTop: SPACE.sm}});
