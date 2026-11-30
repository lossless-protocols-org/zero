import type {CategoryChoice} from '../../domain/types';

/**
 * Suggestions the add form offers after the onboarding defaults (canvas
 * a-cat-add: Rent, Pets, Insurance, Fitness, Personal care, Electronics).
 * Stored in English, as the defaults are, and translated where shown
 * (i18n/displayNames). Not seeded at onboarding: only offered here.
 */
export const MORE_SUGGESTIONS: readonly CategoryChoice[] = [
  {name: 'Rent', icon: 'home', color: '#4D85BB'},
  {name: 'Pets', icon: 'paw-print', color: '#BF6B30'},
  {name: 'Insurance', icon: 'shield-check', color: '#5585A5'},
  {name: 'Fitness', icon: 'dumbbell', color: '#3D9960'},
  {name: 'Personal care', icon: 'sparkles', color: '#B568AA'},
  {name: 'Electronics', icon: 'smartphone', color: '#758595'},
];
