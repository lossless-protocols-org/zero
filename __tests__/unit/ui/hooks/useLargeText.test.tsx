/**
 * The large-text switch follows the system text size while the app runs
 * (A-400, R6: after F06 the Android activity is not recreated on a font-size
 * change, so native emits didUpdateDimensions instead; see FontScaleSync.kt).
 * The event carries the native payload, so React Native's own conversion is
 * covered too.
 */
import {act, renderHook} from '@testing-library/react-native';
import {DeviceEventEmitter, Dimensions} from 'react-native';
import {useLargeText} from '../../../../src/ui/hooks/useLargeText';

const nativeDimensions = (fontScale: number) => {
  const pixels = {width: 1080, height: 2400, scale: 2.625, fontScale, densityDpi: 420};
  return {windowPhysicalPixels: pixels, screenPhysicalPixels: pixels};
};

const changeTextSize = (fontScale: number) =>
  act(() => {
    DeviceEventEmitter.emit('didUpdateDimensions', nativeDimensions(fontScale));
  });

// React Native loads Dimensions lazily, and it subscribes to the native event only then.
beforeAll(() => {
  Dimensions.get('window');
});

afterAll(() => changeTextSize(1));

it('switches to the large-text layout when the text size grows, and back when it shrinks, without a restart', async () => {
  await changeTextSize(1);
  const {result} = await renderHook(() => useLargeText());
  expect(result.current).toBe(false);

  await changeTextSize(2);
  expect(result.current).toBe(true);

  await changeTextSize(1);
  expect(result.current).toBe(false);
});

it('switches at 1.3, the size from which a label and its figure no longer fit side by side', async () => {
  await changeTextSize(1.29);
  const {result} = await renderHook(() => useLargeText());
  expect(result.current).toBe(false);

  await changeTextSize(1.3);
  expect(result.current).toBe(true);
});
