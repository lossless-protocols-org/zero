/**
 * Owner walk 2026-12-12 (Add r1, the Add account form): a switch row in a
 * form's body sat 16 in from the labels and fields around it, because Row
 * always drew a card's 16 side inset. A row is inset only in a card
 * (ListSection, its own card); in a form's body (FormScroll) it is flush.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {Row} from '../../../src/ui/molecules/Row';
import {ToggleRow} from '../../../src/ui/molecules/ToggleRow';
import {ListSection} from '../../../src/ui/molecules/ListSection';
import {FormScroll} from '../../../src/ui/atoms/FormScroll';
import {renderWithTheme} from '../../harness/render';

jest.mock('react-i18next', () => require('../../harness/mocks/reactI18next'));

const sides = (testID: string): unknown =>
  StyleSheet.flatten(screen.getByTestId(testID).props['style'] as StyleProp<ViewStyle>)?.paddingHorizontal; // a host View's style prop

it('a switch row in a form body starts on the fields edge', async () => {
  await renderWithTheme(
    <FormScroll>
      <ToggleRow title="Has a balance" value={false} onValueChange={jest.fn()} testID="toggle" />
    </FormScroll>,
  );
  expect(sides('toggle-body')).toBeUndefined();
});

it('rows in a card keep the 16 inset, also inside a form', async () => {
  await renderWithTheme(
    <FormScroll>
      <ListSection>
        <Row title="Repeats" testID="grouped" />
      </ListSection>
      <Row title="Own card" container="card" testID="card" />
    </FormScroll>,
  );
  expect(sides('grouped-body')).toBe(16);
  expect(sides('card-body')).toBe(16);
});

it('outside a form (a Settings section) a row keeps the 16 inset', async () => {
  await renderWithTheme(<ToggleRow title="Calculator" value onValueChange={jest.fn()} testID="settings" />);
  expect(sides('settings-body')).toBe(16);
});
