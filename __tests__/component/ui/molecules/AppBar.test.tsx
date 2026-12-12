/**
 * AppBar (design audit 2026-12, D-A, D-E; B5 build spec §1; P4-H4, P4-H5,
 * P4-H6, P4-H12, P4-H13, P4-H14, M2, X25): one bar, four variants, where
 * there were a tab header, a pushed header, a Settings header and a sheet
 * header at five title sizes. 56 high, 8 below; the title one line at 24
 * (tab) or 17 (the rest), a header, stopping at the 1.3 title cap; every
 * icon a 48 IconButton in ink; no subtitle.
 */
import React from 'react';
import {Platform, StyleSheet, Text} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {AppBar} from '../../../../src/ui/molecules/AppBar';
import {IconButton} from '../../../../src/ui/atoms/IconButton';
import {TITLE_FONT_CAP} from '../../../../src/ui/typeScale';
import {navigate} from '../../../../src/platform/navigationUtils';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));

afterEach(() => jest.restoreAllMocks()); // Platform.OS back to the default

const styleOf = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props['style']);

/** The button with this label. */
const glyphIn = (name: string) => screen.getByRole('button', {name});

/** Each lucide glyph by its first path (lucide-react-native 1.67): what tells the glyphs apart once drawn. */
const GLYPH = {arrowLeft: 'm12 19-7-7 7-7', chevronLeft: 'm15 18-6-6 6-6', x: 'M18 6 6 18'} as const;

/** The path data of every glyph on screen. */
const drawnPaths = (): unknown[] =>
  screen.container.queryAll(node => typeof node.props['d'] === 'string').map(node => node.props['d']);

describe('every variant', () => {
  it.each([
    ['tab', <AppBar variant="tab" title="Money" />],
    ['pushed', <AppBar variant="pushed" title="Net worth" onBack={jest.fn()} />],
    ['form', <AppBar variant="form" title="Move" leading="close" onLeading={jest.fn()} />],
    ['sheet', <AppBar variant="sheet" title="Theme" onClose={jest.fn()} />],
  ])('%s: 56 high, 8 below', async (_variant, bar) => {
    await renderWithTheme(bar);
    expect(styleOf('app-bar')).toMatchObject({height: 56, marginBottom: 8});
  });

  it.each([
    ['tab', <AppBar variant="tab" title="Money" />, 24],
    ['pushed', <AppBar variant="pushed" title="Money" onBack={jest.fn()} />, 17],
    ['form', <AppBar variant="form" title="Money" leading="back" onLeading={jest.fn()} />, 17],
    ['sheet', <AppBar variant="sheet" title="Money" />, 17],
  ])('%s: the title is a header, one line, at its size, stopping at the title cap', async (_variant, bar, size) => {
    await renderWithTheme(bar);
    const title = screen.getByRole('header', {name: 'Money'});
    expect(StyleSheet.flatten(title.props['style'])).toMatchObject({fontSize: size});
    expect(title.props['numberOfLines']).toBe(1);
    expect(title.props['maxFontSizeMultiplier']).toBe(TITLE_FONT_CAP);
  });

  it('has no subtitle to give', () => {
    // @ts-expect-error a bar has no subtitle (P4-H8): what the screen acts on is its first row (ItemContext).
    const element = <AppBar variant="pushed" title="Settle" subtitle="Ravi" onBack={jest.fn()} />;
    expect(element).toBeTruthy();
  });
});

describe('tab', () => {
  it('ends with the gear named for what it does (Open settings): a 48 IconButton in ink, and no avatar or greeting (D-E, M2)', async () => {
    const colors = await themeColors();
    await renderWithTheme(<AppBar variant="tab" title="Money" />);
    const gear = screen.getByRole('button', {name: 'common.openSettings'});
    expect(StyleSheet.flatten(gear.props['style'])).toMatchObject({width: 48, height: 48});
    expect(gear.props['hitSlop']).toBeUndefined();
    // The glyph is a lucide Svg (the button's one child): its stroke is the colour it paints with.
    const [glyph] = gear.children;
    expect(typeof glyph === 'object' ? glyph?.props['stroke'] : undefined).toBe(colors.primaryText);
    expect(screen.queryByLabelText('sheets.changeName')).toBeNull();
    await fireEvent.press(gear);
    expect(navigate).toHaveBeenCalledWith('SettingsScreen');
  });

  it('draws its own actions before the gear', async () => {
    await renderWithTheme(
      <AppBar
        variant="tab"
        title="Reports"
        actions={[<IconButton key="share" icon="share-2" accessibilityLabel="Share" onPress={jest.fn()} />]}
      />,
    );
    const buttons = screen.getAllByRole('button').map(button => button.props['accessibilityLabel']);
    expect(buttons).toEqual(['Share', 'common.openSettings']);
  });

  it('takes a title of its own (Home: the month)', async () => {
    await renderWithTheme(<AppBar variant="tab" title={<Text accessibilityRole="header">October</Text>} />);
    expect(screen.getByRole('header', {name: 'October'})).toBeOnTheScreen();
  });

  it('starts its words on the gutter and hangs the gear box 12 into it', async () => {
    await renderWithTheme(<AppBar variant="tab" title="Money" />);
    expect(styleOf('app-bar')).toMatchObject({marginLeft: 0, marginRight: -12});
  });
});

describe('pushed', () => {
  it('Android: arrow-left, the title starting after it', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderWithTheme(<AppBar variant="pushed" title="Net worth" onBack={jest.fn()} />);
    expect(drawnPaths()).toContain(GLYPH.arrowLeft);
    expect(drawnPaths()).not.toContain(GLYPH.chevronLeft);
    expect(StyleSheet.flatten(screen.getByText('Net worth').props['style']).textAlign).not.toBe('center');
  });

  it('iOS: chevron-left, the title centred between two 48 boxes', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithTheme(<AppBar variant="pushed" title="Net worth" onBack={jest.fn()} />);
    expect(drawnPaths()).toContain(GLYPH.chevronLeft);
    expect(drawnPaths()).not.toContain(GLYPH.arrowLeft);
    expect(StyleSheet.flatten(screen.getByText('Net worth').props['style']).textAlign).toBe('center');
    expect(styleOf('app-bar-trailing')).toMatchObject({width: 48, height: 48});
  });

  it('goes back by the label every flow taps', async () => {
    const onBack = jest.fn();
    await renderWithTheme(<AppBar variant="pushed" title="Net worth" onBack={onBack} />);
    await fireEvent.press(glyphIn('common.goBack'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('keeps its trailing 48 slot with or without an action, so the title never moves (X25)', async () => {
    const shown = await renderWithTheme(<AppBar variant="pushed" title="Trends" onBack={jest.fn()} />);
    expect(styleOf('app-bar-trailing')).toMatchObject({width: 48, height: 48});
    const before = styleOf('app-bar');
    await shown.rerender(
      <AppBar
        variant="pushed"
        title="Trends"
        onBack={jest.fn()}
        trailing={<IconButton icon="share-2" accessibilityLabel="Share" onPress={jest.fn()} />}
      />,
    );
    expect(styleOf('app-bar-trailing')).toMatchObject({width: 48, height: 48});
    expect(screen.getByRole('button', {name: 'Share'})).toBeOnTheScreen();
    expect(styleOf('app-bar')).toEqual(before);
  });

  it('hangs both 48 boxes 12 into the gutter, so the glyphs line up with it', async () => {
    await renderWithTheme(<AppBar variant="pushed" title="Net worth" onBack={jest.fn()} />);
    expect(styleOf('app-bar')).toMatchObject({marginLeft: -12, marginRight: -12});
  });

  it('with no words draws no header: a sheet of row actions with no name, a record that is gone', async () => {
    const shown = await renderWithTheme(<AppBar variant="pushed" title="" onBack={jest.fn()} />);
    expect(screen.queryByRole('header')).toBeNull();
    expect(screen.getByRole('button', {name: 'common.goBack'})).toBeOnTheScreen();
    await shown.rerender(<AppBar variant="sheet" title="" onClose={jest.fn()} />);
    expect(screen.queryByRole('header')).toBeNull();
  });
});

describe('form', () => {
  it('leads with a close (x) that says Close', async () => {
    const onLeading = jest.fn();
    await renderWithTheme(<AppBar variant="form" title="Move" leading="close" onLeading={onLeading} />);
    expect(drawnPaths()).toContain(GLYPH.x);
    await fireEvent.press(glyphIn('common.close'));
    expect(onLeading).toHaveBeenCalledTimes(1);
  });

  it('or with the platform back', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await renderWithTheme(<AppBar variant="form" title="Move" leading="back" onLeading={jest.fn()} />);
    expect(drawnPaths()).toContain(GLYPH.chevronLeft);
    expect(glyphIn('common.goBack')).toBeOnTheScreen();
  });

  // Owner walk 2026-12-12 (Add r1): a form's bar is words only, as every pushed screen's; the add
  // form's Spent / Money in switch moved to the body (EntryKindSwitch).
  it('titles a form in words, as a header, like a pushed screen', async () => {
    await renderWithTheme(<AppBar variant="form" title="Add spent" leading="back" onLeading={jest.fn()} />);
    expect(screen.getByRole('header', {name: 'Add spent'})).toBeOnTheScreen();
  });
});

describe('sheet', () => {
  it('closes by a 48 IconButton, no filled circle', async () => {
    const onClose = jest.fn();
    await renderWithTheme(<AppBar variant="sheet" title="Theme" onClose={onClose} />);
    const close = glyphIn('common.close');
    expect(StyleSheet.flatten(close.props['style'])).toMatchObject({width: 48, height: 48});
    expect(StyleSheet.flatten(close.props['style']).backgroundColor).toBeUndefined();
    await fireEvent.press(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('has no close when it is not given one, and says its description under the bar', async () => {
    await renderWithTheme(<AppBar variant="sheet" title="Theme" description="Follows the phone by default" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(StyleSheet.flatten(screen.getByText('Follows the phone by default').props['style'])).toMatchObject({
      fontSize: 13,
    });
  });
});
