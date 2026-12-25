/**
 * The name step creates the user (and with it the default account). O9
 * (design audit 2026-12) puts a back control on every step after Welcome, so
 * coming back here from the categories step and pressing Continue again is
 * an ordinary path: it renames the user it made, and never makes a second
 * user with a second default account.
 */
import {act, screen, waitFor} from '@testing-library/react-native';
import {Q} from '@nozbe/watermelondb';
import {database} from '../../../../../../src/data/database/database';
import type {User} from '../../../../../../src/data/database/models';
import {usePersonalize} from '../../../../../../src/features/onboarding/screens/PersonalizeScreen/usePersonalize';
import {renderHookInApp} from '../../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../../src/platform/navigationUtils', () => ({
  ...jest.requireActual('../../../../../../src/platform/navigationUtils'),
  navigate: jest.fn(),
}));

const users = () => database.get<User>('users').query().fetch();
const accounts = () => database.get('accounts').query(Q.where('is_default', true)).fetchCount();

it('back to the name step and Continue again renames the one user; nothing is created twice', async () => {
  const {result} = await renderHookInApp(() => usePersonalize());
  await act(async () => result.current.setName('Ada'));
  await act(async () => result.current.handleSubmit());
  await act(async () => result.current.setName('Bea'));
  await act(async () => result.current.handleSubmit());

  const all = await users();
  expect(all.map(user => user.username)).toEqual(['Bea']);
  expect(await accounts()).toBe(1);
});

it('saves the name without its outer spaces, and refuses one of only spaces', async () => {
  // B04: '   ' passed the 3-character minimum and was saved as the profile name.
  const {result} = await renderHookInApp(() => usePersonalize());
  await act(async () => result.current.setName('   '));
  await act(async () => result.current.handleSubmit());
  expect((await users()).map(user => user.username)).not.toContain('   ');

  await act(async () => result.current.setName('  Ada  '));
  await act(async () => result.current.handleSubmit());
  expect((await users()).map(user => user.username)).toContain('Ada');
});

it('creates the user when the stored id has no row', async () => {
  // B01: the session still held the id of a user a fresh start had deleted.
  const {result} = await renderHookInApp(() => usePersonalize());
  await act(async () => result.current.setName('Ada'));
  await act(async () => result.current.handleSubmit());
  await database.write(async () => {
    const all = await users();
    await Promise.all(all.map(user => user.destroyPermanently()));
  });

  await act(async () => result.current.setName('Bea'));
  // Not awaited: a failure shows "couldn't be saved" and waits for a tap that never comes here.
  void act(() => {
    void result.current.handleSubmit();
  });

  await waitFor(async () => expect((await users()).map(user => user.username)).toEqual(['Bea']));
  expect(screen.queryByText('onboarding.saveFailed')).toBeNull();
});
