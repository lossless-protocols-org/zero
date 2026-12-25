import {useWindowDimensions} from 'react-native';

/** The system text size from which a row stacks its figure under its label (H1): BudgetMeter's LARGE_TEXT_SCALE. */
const LARGE_TEXT_FROM = 1.3;

/** True when the user's system text size is large enough that a label and its figure no longer fit side by side (M1, H1). */
export const useLargeText = (): boolean => useWindowDimensions().fontScale >= LARGE_TEXT_FROM;
