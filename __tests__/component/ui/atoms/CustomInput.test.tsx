/**
 * CustomInput on FieldFrame (design audit 2026-12, X9, BK7):
 * - one look: both old branches (with and without an icon) are the frame;
 *   `leading` draws an icon in it; every error is the frame's error line;
 * - a hidden entry (a passphrase) gets a trailing eye button that shows and
 *   hides it, named for screen readers.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {CustomInput} from '../../../../src/ui/atoms/CustomInput';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const Field = (
  props: Partial<React.ComponentProps<typeof CustomInput>> & {
    colors: React.ComponentProps<typeof CustomInput>['colors'];
  },
) => <CustomInput input="" setInput={jest.fn()} label="Passphrase" testID="field" {...props} />;

it('toggles a hidden entry with a named eye button', async () => {
  const colors = await themeColors();
  await renderWithTheme(<Field colors={colors} secureTextEntry />);
  expect(screen.getByLabelText('Passphrase').props['secureTextEntry']).toBe(true);
  await fireEvent.press(screen.getByRole('button', {name: 'common.showPassphrase'}));
  expect(screen.getByLabelText('Passphrase').props['secureTextEntry']).toBe(false);
  await fireEvent.press(screen.getByRole('button', {name: 'common.hidePassphrase'}));
  expect(screen.getByLabelText('Passphrase').props['secureTextEntry']).toBe(true);
});

it('has no eye on a plain field', async () => {
  const colors = await themeColors();
  await renderWithTheme(<Field colors={colors} />);
  expect(screen.queryByRole('button')).toBeNull();
});

it('shows the caller error in the frame: red border, hint, announced', async () => {
  const colors = await themeColors();
  await renderWithTheme(<Field colors={colors} externalError="Already exists" />);
  expect(StyleSheet.flatten(screen.getByTestId('field-box').props['style'])).toMatchObject({
    borderColor: colors.error,
    borderWidth: 1.5,
  });
  expect(screen.getByLabelText('Passphrase').props['accessibilityHint']).toBe('Already exists');
  expect(screen.getByText('Already exists').props['accessibilityLiveRegion']).toBe('polite');
});

it('falls back to the placeholder as its name when it has no label', async () => {
  const colors = await themeColors();
  await renderWithTheme(<Field colors={colors} label={undefined} placeholder="Search currency" leading="search" />);
  expect(screen.getByLabelText('Search currency')).toBeTruthy();
});

it('is not editable and dims when disabled', async () => {
  const colors = await themeColors();
  await renderWithTheme(<Field colors={colors} disabled />);
  expect(screen.getByLabelText('Passphrase').props['editable']).toBe(false);
  expect(StyleSheet.flatten(screen.getByTestId('field').props['style'])).toMatchObject({opacity: 0.6});
});

it('links the visible label to the input for Android screen readers', async () => {
  const colors = await themeColors();
  await renderWithTheme(<Field colors={colors} label="Category name" />);
  const input = screen.getByLabelText('Category name');
  const labelId = screen.getByText('Category name').props['nativeID'];
  expect(labelId).toEqual(expect.any(String));
  expect(input.props['accessibilityLabelledBy']).toBe(labelId);
});

it('names the field the user sees in its rule messages', async () => {
  const colors = await themeColors();
  const schema = {
    issues: (_value: string, field?: string) => [{message: `${field ?? '?'} is too long`}],
    isValid: () => false,
  };
  await renderWithTheme(<Field colors={colors} label="Note" input="x" schema={schema} />);
  await fireEvent(screen.getByLabelText('Note'), 'blur');
  expect(screen.getByText('Note is too long')).toBeTruthy();
});
