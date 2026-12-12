import {createContext} from 'react';

/**
 * Whether a Row draws its 16 side inset (owner walk 2026-12-12). True in a
 * card (ListSection, a Settings section, a row that is its own card): the
 * words sit 16 inside the card's edge. False in a form's body (FormScroll)
 * and a sheet's fields, where there is no card: a switch row then starts on
 * the same left edge as the labels and fields above and below it.
 */
export const RowInsetContext = createContext(true);
