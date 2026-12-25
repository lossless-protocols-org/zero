/**
 * Settings > Name (B04, manual-2026-12 F08): the name is checked and saved as
 * it will be shown, without outer spaces, so a name of only spaces cannot be
 * saved and " Ra" does not pass the 3-letter minimum.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {ChangeNameSheet} from '../../../../src/ui/sheets/ChangeNameSheet';
import {renderInApp} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));

beforeEach(() => jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined));
afterEach(() => jest.restoreAllMocks());

const open = (onUpdate = jest.fn()) =>
  renderInApp(<ChangeNameSheet sheetId="change-name-sheet" payload={{currentName: 'Ada', onUpdate}} />);

const field = () => screen.getByLabelText('sheets.nameplaceholder');
const save = () => screen.getByRole('button', {name: 'common.save'});

it('saves the name without its outer spaces', async () => {
  const onUpdate = jest.fn();
  await open(onUpdate);
  await fireEvent.changeText(field(), '  Asha  ');
  await fireEvent.press(save());
  expect(onUpdate).toHaveBeenCalledWith('Asha');
});

it('keeps Save off for a name of only spaces or too short once trimmed', async () => {
  await open();
  await fireEvent.changeText(field(), '   ');
  expect(save().props['accessibilityState']).toMatchObject({disabled: true});
  await fireEvent.changeText(field(), ' Ra');
  expect(save().props['accessibilityState']).toMatchObject({disabled: true});
});
