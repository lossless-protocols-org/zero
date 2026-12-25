/** "Share as PDF" (plan P12): one at a time, built only when asked, and a failure is logged and said. */
import {act} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {useSharePdf} from '../../../../../src/features/reports/hooks/useSharePdf';
import * as errorLog from '../../../../../src/platform/errorLog';
import * as reportPdf from '../../../../../src/pro/reportPdf';
import {dialogsSaid, holdAlerts, resetDialogs} from '../../../../harness/mocks/dialogs';
import {renderHookInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);

const doc: reportPdf.ReportDoc = {title: 't', subtitle: 's', footer: 'f', direction: 'ltr', blocks: []};

// PD2: the confirm sheet answers Share (true) unless a test says otherwise.
let confirm: jest.SpyInstance;
beforeEach(() => {
  resetDialogs();
  confirm = jest.spyOn(SheetManager, 'show').mockResolvedValue(true);
});
afterEach(() => jest.restoreAllMocks());

it('builds the document when asked and hands it over with its name', async () => {
  const shared = jest.spyOn(reportPdf, 'shareReportPdf').mockResolvedValue('shared');
  const build = jest.fn(() => doc);
  const {result} = await renderHookInApp(() => useSharePdf());
  expect(build).not.toHaveBeenCalled();
  await act(() => result.current.share(build, 'zero 2026-11-01'));
  expect(shared).toHaveBeenCalledWith(doc, 'zero 2026-11-01');
  expect(result.current.sharing).toBe(false);
  expect(dialogsSaid()).toEqual([]);
});

// PD2 (design audit 2026-12): the tap went straight to the system share sheet. Now a small sheet
// says first what the file holds (read from the built document) and shares only on Share.
describe('PD2: what the PDF holds, said before it is shared', () => {
  const entries: reportPdf.ReportDoc = {
    ...doc,
    blocks: [
      {type: 'heading', text: 'reports.pdfEntries'},
      {
        type: 'table',
        columns: [{title: 'Title', align: 'start', weight: 1}],
        rows: [['Groceries'], ['Boots'], ['Chai']],
        total: ['Total'],
      },
    ],
  };

  it('says how many entries it names by title, and shares only after Share', async () => {
    const order: string[] = [];
    confirm.mockImplementation(async () => {
      order.push('confirm');
      return true;
    });
    const shared = jest.spyOn(reportPdf, 'shareReportPdf').mockImplementation(async () => {
      order.push('share');
      return 'shared';
    });
    const {result} = await renderHookInApp(() => useSharePdf());
    await act(() => result.current.share(() => entries, 'a'));
    expect(confirm).toHaveBeenCalledWith('pdf-share-sheet', {payload: {count: 3}});
    expect(order).toEqual(['confirm', 'share']);
    expect(shared).toHaveBeenCalledWith(entries, 'a');
  });

  it('a document that lists no entries says so (a count of 0)', async () => {
    jest.spyOn(reportPdf, 'shareReportPdf').mockResolvedValue('shared');
    const {result} = await renderHookInApp(() => useSharePdf());
    await act(() => result.current.share(() => doc, 'a'));
    expect(confirm).toHaveBeenCalledWith('pdf-share-sheet', {payload: {count: 0}});
  });

  it('Cancel, or the sheet swiped away, shares nothing and frees the button', async () => {
    const shared = jest.spyOn(reportPdf, 'shareReportPdf').mockResolvedValue('shared');
    const {result} = await renderHookInApp(() => useSharePdf());
    confirm.mockResolvedValueOnce(false);
    await act(() => result.current.share(() => doc, 'a'));
    confirm.mockResolvedValueOnce(undefined);
    await act(() => result.current.share(() => doc, 'a'));
    expect(shared).not.toHaveBeenCalled();
    expect(result.current.sharing).toBe(false);
    expect(dialogsSaid()).toEqual([]);
  });

  it('a second tap while the sheet is open opens no second sheet', async () => {
    let answer: (yes: boolean) => void = () => undefined;
    confirm.mockImplementation(() => new Promise(resolve => (answer = resolve)));
    const shared = jest.spyOn(reportPdf, 'shareReportPdf').mockResolvedValue('shared');
    const {result} = await renderHookInApp(() => useSharePdf());
    let first: Promise<void> = Promise.resolve();
    await act(async () => {
      first = result.current.share(() => doc, 'a');
    });
    await act(() => result.current.share(() => doc, 'b'));
    expect(confirm).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer(true);
      await first;
    });
    expect(shared).toHaveBeenCalledTimes(1);
  });
});

it('two taps make one PDF', async () => {
  let finish: () => void = () => undefined;
  const shared = jest
    .spyOn(reportPdf, 'shareReportPdf')
    .mockImplementation(() => new Promise(resolve => (finish = () => resolve('shared'))));
  const {result} = await renderHookInApp(() => useSharePdf());
  let both: Promise<unknown> = Promise.resolve();
  await act(async () => {
    both = Promise.all([result.current.share(() => doc, 'a'), result.current.share(() => doc, 'b')]);
  });
  expect(result.current.sharing).toBe(true);
  await act(async () => {
    finish();
    await both;
  });
  expect(shared).toHaveBeenCalledTimes(1);
  expect(result.current.sharing).toBe(false);
});

it('a failure is logged and said, and the button works again', async () => {
  const logged = jest.spyOn(errorLog, 'appendErrorLog').mockImplementation(() => undefined);
  jest.spyOn(reportPdf, 'shareReportPdf').mockRejectedValueOnce(new Error('report: IOException'));
  const {result} = await renderHookInApp(() => useSharePdf());
  await act(() => result.current.share(() => doc, 'a'));
  expect(logged).toHaveBeenCalled();
  expect(dialogsSaid()).toEqual(['error: reports.pdfFailed']);
  jest.spyOn(reportPdf, 'shareReportPdf').mockResolvedValue('shared');
  await act(() => result.current.share(() => doc, 'a'));
  expect(dialogsSaid()).toHaveLength(1);
});

// iOS walk 2026-11-29 (IOS-6): the share sheet was up when the native side said it could not be
// shown, so the error alert waited behind it and was never dismissed. The button stayed busy for
// as long as that alert was unanswered: until the app was relaunched. Busy ends when the share
// settles, whatever happens to the alert after it.
it('a failure frees the button at once, even while its alert is still waiting to be dismissed', async () => {
  jest.spyOn(errorLog, 'appendErrorLog').mockImplementation(() => undefined);
  holdAlerts();
  const shared = jest
    .spyOn(reportPdf, 'shareReportPdf')
    .mockRejectedValueOnce(new Error('report: the share sheet could not be shown'));
  const {result} = await renderHookInApp(() => useSharePdf());
  await act(async () => {
    void result.current.share(() => doc, 'a'); // its alert is never dismissed, so it never returns
  });
  expect(dialogsSaid()).toEqual(['error: reports.pdfFailed']);
  expect(result.current.sharing).toBe(false);
  shared.mockResolvedValue('shared');
  await act(async () => {
    void result.current.share(() => doc, 'b');
  });
  expect(shared).toHaveBeenCalledTimes(2);
});
