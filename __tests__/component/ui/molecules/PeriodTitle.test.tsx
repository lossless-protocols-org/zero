/**
 * PeriodTitle (design audit 2026-12, D-E, P4-H7; B5 build spec §5): one
 * period title for Home (in its bar, at 24), Reports and Trends (at 17) and
 * the category list (static). the old month navigator's internals moved here; its
 * cases are carried over: the forward chevron swallows its tap when there is
 * no next month (a disabled touchable lets the tap fall through and open the
 * picker, M12).
 * Fix run F1: F78 (the chevrons stay at the largest text).
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {PeriodTitle} from '../../../../src/ui/molecules/PeriodTitle';
import {TITLE_FONT_CAP} from '../../../../src/ui/typeScale';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

beforeEach(() => {
  mockWindow.fontScale = 1;
});

const OCTOBER = {label: 'October 2026', name: 'October', shortLabel: 'Oct 2026', isCurrentYear: true};

type Props = React.ComponentProps<typeof PeriodTitle>;

const show = async (props: Partial<Props> = {}) => {
  const onShift = jest.fn();
  const onOpenPicker = jest.fn();
  await renderWithTheme(
    <PeriodTitle
      period={OCTOBER}
      size="screen"
      canGoForward
      onShift={onShift}
      onOpenPicker={onOpenPicker}
      {...props}
    />,
  );
  return {onShift, onOpenPicker};
};

it("a tab's title (Home) hangs its first chevron into the gutter, so its stroke starts where the words below do", async () => {
  await show({testID: 'period'});
  expect(StyleSheet.flatten(screen.getByTestId('period').props['style']).marginLeft).toBe(-20);
});

it('a title in content (Reports, Trends) does not hang', async () => {
  await show({testID: 'period', size: 'bar'});
  expect(StyleSheet.flatten(screen.getByTestId('period').props['style']).marginLeft).toBeUndefined();
});

describe('the words', () => {
  it('this year: the month name alone, read in full', async () => {
    await show();
    expect(screen.getByText('October')).toBeOnTheScreen();
    expect(screen.getByLabelText('October 2026')).toBeOnTheScreen();
  });

  it('another year: the short form with its year', async () => {
    await show({period: {label: 'September 2025', name: 'September', shortLabel: 'Sep 2025', isCurrentYear: false}});
    expect(screen.getByText('Sep 2025')).toBeOnTheScreen();
    expect(screen.queryByText('September')).toBeNull();
  });

  it('a month name longer than 10 characters (a long locale) takes the short form', async () => {
    await show({
      period: {label: 'Сентябрь 2026 года', name: 'сентябрь года', shortLabel: 'сент. 2026', isCurrentYear: true},
    });
    expect(screen.getByText('сент. 2026')).toBeOnTheScreen();
    expect(screen.getByLabelText('Сентябрь 2026 года')).toBeOnTheScreen();
  });

  it('a month named by its days (months start on the 20th) keeps its days: there is no shorter name', async () => {
    const days = '20 Oct – 19 Nov';
    await show({period: {label: days, name: days, shortLabel: days, isCurrentYear: true}});
    expect(screen.getByText(days)).toBeOnTheScreen();
  });

  it('a suffix follows the month, and is said with it', async () => {
    await show({suffix: 'so far', size: 'bar'});
    expect(screen.getByText('so far')).toBeOnTheScreen();
    expect(screen.getByLabelText('October 2026, so far')).toBeOnTheScreen();
  });
});

describe('the sizes', () => {
  it.each([
    ['screen', 24],
    ['bar', 17],
  ] as const)('%s is %p, one line, stopping at the title cap', async (size, fontSize) => {
    await show({size});
    const text = screen.getByText('October');
    expect(StyleSheet.flatten(text.props['style'])).toMatchObject({fontSize});
    expect(text.props['numberOfLines']).toBe(1);
    expect(text.props['maxFontSizeMultiplier']).toBe(TITLE_FONT_CAP);
  });
});

describe('the chevrons', () => {
  it('are 48 boxes', async () => {
    await show();
    for (const name of ['home.previousMonth', 'home.nextMonth']) {
      expect(StyleSheet.flatten(screen.getByRole('button', {name}).props['style'])).toMatchObject({
        width: 48,
        height: 48,
      });
    }
  });

  it('step back and forward a month', async () => {
    const {onShift} = await show();
    await fireEvent.press(screen.getByLabelText('home.previousMonth'));
    await fireEvent.press(screen.getByLabelText('home.nextMonth'));
    expect(onShift.mock.calls).toEqual([[-1], [1]]);
  });

  it('swallow the forward tap when there is no next month, without being a disabled touchable', async () => {
    const {onShift, onOpenPicker} = await show({canGoForward: false});
    const forward = screen.getByLabelText('home.nextMonthUnavailable');
    expect(forward).not.toBeDisabled();
    await fireEvent.press(forward);
    expect(onShift).not.toHaveBeenCalled();
    expect(onOpenPicker).not.toHaveBeenCalled();
  });

  // F78 (manual 2026-12, I-042): above 1.3× text they left the title, so at the largest text the
  // month could only be changed through the picker. They stay; the title is capped and shrinks.
  it('stay reachable at the largest text size, beside a title that opens the picker', async () => {
    mockWindow.fontScale = 3.1;
    const {onShift} = await show();
    await fireEvent.press(screen.getByLabelText('home.previousMonth'));
    expect(onShift).toHaveBeenCalledWith(-1);
    expect(screen.getByLabelText('home.nextMonth')).toBeOnTheScreen();
    expect(screen.getByLabelText('October 2026')).toBeOnTheScreen();
  });

  it('stay at large text when they are the only way to change the month', async () => {
    mockWindow.fontScale = 1.5;
    await show({onOpenPicker: undefined});
    expect(screen.getByLabelText('home.previousMonth')).toBeOnTheScreen();
  });

  it('are not drawn on a static title (the category list)', async () => {
    await show({onShift: undefined, onOpenPicker: undefined});
    expect(screen.queryByLabelText('home.previousMonth')).toBeNull();
    expect(screen.getByRole('header', {name: 'October 2026'})).toBeOnTheScreen();
  });
});

describe('the picker', () => {
  it('opens from the title, which says what it does', async () => {
    const {onOpenPicker} = await show();
    const title = screen.getByRole('button', {name: 'October 2026'});
    expect(title.props['accessibilityHint']).toBe('sheets.pickMonthHint');
    await fireEvent.press(title);
    expect(onOpenPicker).toHaveBeenCalledTimes(1);
  });

  it('without a picker the title is a header', async () => {
    await show({onOpenPicker: undefined});
    expect(screen.getByRole('header', {name: 'October 2026'})).toBeOnTheScreen();
  });
});
