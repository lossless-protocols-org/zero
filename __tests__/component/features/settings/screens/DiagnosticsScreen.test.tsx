/**
 * Settings > Diagnostics. F26 (manual-2026-12, I-056): only the error entries
 * scrolled, so at the largest text the store and Accounts blocks ran off the
 * screen with no way to reach them. F25 (A-043): the per-entry "Email this
 * error" was a bare 14 glyph (35 px with its slop) and Share / Email / Clear
 * were about 38 dp tall.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import type {TestInstance} from 'test-renderer';
import {DiagnosticsScreen} from '../../../../../src/features/settings/screens/DiagnosticsScreen';
import {appendErrorLog, clearErrorLog} from '../../../../../src/platform/errorLog';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

beforeEach(() => {
  clearErrorLog();
  appendErrorLog(new Error('Lunch would not save'), false);
});
afterEach(() => {
  clearErrorLog();
});

const scrollViews = () => screen.container.queryAll(node => node.type === 'RCTScrollView');
const inside = (outer: TestInstance, inner: TestInstance) => outer.queryAll(node => node === inner).length > 0;

it('scrolls the store and account blocks with the entries', async () => {
  await renderInApp(<DiagnosticsScreen />);
  const [scroll, ...others] = scrollViews();
  if (!scroll) {
    throw new Error('no ScrollView');
  }
  expect(others).toHaveLength(0);
  expect(inside(scroll, screen.getByText('diagnostics.store'))).toBe(true);
  expect(inside(scroll, screen.getByText(/Lunch would not save/))).toBe(true);
  expect(inside(scroll, screen.getByRole('button', {name: 'diagnostics.share'}))).toBe(true);
});

it('gives every control at least the platform minimum touch size', async () => {
  await renderInApp(<DiagnosticsScreen />);
  for (const name of ['diagnostics.share', 'diagnostics.email', 'diagnostics.clear']) {
    const style = StyleSheet.flatten(screen.getByRole('button', {name}).props['style']);
    expect(style.minHeight).toBeGreaterThanOrEqual(48);
  }
  const entry = StyleSheet.flatten(screen.getByRole('button', {name: 'diagnostics.emailEntry'}).props['style']);
  expect(entry).toMatchObject({width: 48, height: 48});
});
