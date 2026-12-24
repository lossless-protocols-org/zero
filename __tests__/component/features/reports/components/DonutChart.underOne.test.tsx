/**
 * B178 (REP-108): the centre of the ring says a picked slice's share by the
 * rule its row uses (domain/categoryShare): under one percent is "<1%", never "0%".
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {DonutChart} from '../../../../../src/features/reports/components/DonutChart';
import {buildGeometry, buildSegments, segmentAtPoint} from '../../../../../src/features/reports/donutGeometry';
import {useThemeColors} from '../../../../../src/ui/hooks/useThemeColors';
import {renderWithTheme} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

const SIZE = 200;
const DATA = [
  {key: 'rent', label: 'Rent', value: 9990, color: '#111111'},
  {key: 'tea', label: 'Tea', value: 10, color: '#222222'},
];

const Chart = () => <DonutChart data={DATA} colors={useThemeColors()} size={SIZE} accessibilityLabel="ring" />;

/** A point on the ring inside the slice `key`, found with the chart's own hit test. */
const pointIn = (key: string): {locationX: number; locationY: number} => {
  const geometry = buildGeometry(SIZE);
  const segments = buildSegments(DATA, geometry);
  for (let degrees = 0; degrees < 360; degrees += 0.25) {
    const radians = (degrees * Math.PI) / 180;
    const locationX = geometry.center + geometry.radius * Math.cos(radians);
    const locationY = geometry.center + geometry.radius * Math.sin(radians);
    if (segmentAtPoint(locationX, locationY, geometry, segments)?.key === key) {
      return {locationX, locationY};
    }
  }
  throw new Error(`no point on the ring is in ${key}`);
};

const texts = () => screen.container.queryAll(node => node.type === 'Text').map(node => node.children.join(''));

it('REP-108 a picked slice of 0.1% reads "<1%" in the centre, as its row does', async () => {
  await renderWithTheme(<Chart />);
  await fireEvent.press(screen.getByLabelText('ring'), {nativeEvent: pointIn('tea')});
  expect(texts()).toEqual(['Tea', '10', 'reports.underOnePercent']);
});

it('a picked slice of one percent or more reads its whole percent', async () => {
  await renderWithTheme(<Chart />);
  await fireEvent.press(screen.getByLabelText('ring'), {nativeEvent: pointIn('rent')});
  expect(texts()).toEqual(['Rent', '9990', '100%']);
});
