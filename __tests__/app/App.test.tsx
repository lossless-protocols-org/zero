/**
 * The whole app mounts: store, theme, dialogs, navigation and the start-up
 * probe, on the LokiJS database jest.setup.js installs. A fresh install (no
 * user row) lands on Welcome. It used to render a stub database and assert
 * nothing, so it passed whatever the tree showed (audit 2026-11-08 §7.5).
 * The button reads "Get started" in sentence case (X22, design audit 2026-12).
 */
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import App from '../../App';

it('a fresh install opens on Welcome, ready to start', async () => {
  await render(<App />);
  // Nothing to migrate on a new install: no "Updating" screen (schemaUpgrade.test.tsx has the other side).
  expect(screen.queryByText('Updating your data…')).toBeNull();
  expect(await screen.findByText('Get started')).toBeOnTheScreen();
  // O1: no Splash; the tagline is Welcome's subtitle.
  expect(screen.getByText('Count every penny. Privately.')).toBeOnTheScreen();
});
