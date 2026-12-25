/**
 * PD2 (design audit 2026-12): before a report PDF is shared, a small sheet
 * says what the file holds (the entries it names by title, or none) and that
 * it is made on this phone; Share closes it with true, Cancel with false.
 * Rendered in the app shell: the sheet's ScrollView (F106) needs the gesture root.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {PdfShareSheet} from '../../../../src/ui/sheets/PdfShareSheet';
import {setMockTranslations} from '../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));

let hide: jest.SpyInstance;
beforeEach(() => {
  hide = jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
});
afterEach(() => {
  setMockTranslations({});
  jest.restoreAllMocks();
});

it('says how many entries it names by title, and Share closes it with true', async () => {
  setMockTranslations({'reports.pdfHoldsEntries': 'all {{count}} entries'});
  await renderInApp(<PdfShareSheet sheetId="pdf-share-sheet" payload={{count: 42}} />);
  expect(screen.getByText('all 42 entries')).toBeTruthy();
  expect(screen.getByText('reports.pdfMadeHere')).toBeTruthy();
  await fireEvent.press(screen.getByText('reports.pdfShare'));
  expect(hide).toHaveBeenCalledWith('pdf-share-sheet', {payload: true});
});

it('with no entries listed it says so, and Cancel closes it with false', async () => {
  await renderInApp(<PdfShareSheet sheetId="pdf-share-sheet" payload={{count: 0}} />);
  expect(screen.getByText('reports.pdfHoldsNoEntries')).toBeTruthy();
  expect(screen.queryByText(/reports.pdfHoldsEntries/)).toBeNull();
  await fireEvent.press(screen.getByText('common.cancel'));
  expect(hide).toHaveBeenCalledWith('pdf-share-sheet', {payload: false});
});

// F106 (manual-2026-12, I-048): the words and both buttons sat in a plain View, so at the largest
// text Share and Cancel fell below the screen. The words scroll and give way; the buttons sit
// under them, outside, so they stay in reach.
it('scrolls its body so Share and Cancel stay reachable at the largest text', async () => {
  await renderInApp(<PdfShareSheet sheetId="pdf-share-sheet" payload={{count: 3}} />);
  const body = screen.getByTestId('pdf-share-body');
  expect(body.type).toBe('RCTScrollView');
  expect(body).toContainElement(screen.getByText('reports.pdfMadeHere'));
  expect(body).not.toContainElement(screen.getByText('reports.pdfShare'));
  expect(StyleSheet.flatten(body.props['style'])).toMatchObject({flexShrink: 1});
});
