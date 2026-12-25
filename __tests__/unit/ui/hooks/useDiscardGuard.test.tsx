/**
 * F143 (A-083, RULE-008), owner ruling A4: leaving a form asks "Discard
 * changes?" only when its values differ from the values it opened with. A
 * save or delete that went through leaves with no question (leaveSaved), and
 * a save that failed keeps the guard on. Mounted under a real native stack, so
 * every way back (the header's goBack, Android's back, iOS's swipe-back pop,
 * a replace) goes through usePreventRemove as on a phone.
 */
import React, {useState} from 'react';
import {Pressable, Text, TextInput} from 'react-native';
import {
  NavigationContainer,
  StackActions,
  createNavigationContainerRef,
  type NavigationContainerRef,
} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {renderInApp} from '../../../harness/render';
import {goBack, setNavigationRef} from '../../../../src/platform/navigationUtils';
import {leaveSaved, useDiscardGuard} from '../../../../src/ui/hooks/useDiscardGuard';
import type {HomeStackParamList} from '../../../../src/navigation/types';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

type Params = {List: undefined; Form: {ready?: boolean} | undefined; Other: undefined};
const Stack = createNativeStackNavigator<Params>();
const ref = createNavigationContainerRef<Params>();

const List = () => <Text>list screen</Text>;
const Other = () => <Text>other screen</Text>;

const Form = ({route}: {route: {params?: {ready?: boolean}}}) => {
  const [amount, setAmount] = useState('');
  const [loadedNote, setLoadedNote] = useState('');
  const ready = route.params?.ready ?? true;
  useDiscardGuard({amount, note: loadedNote}, ready);
  const save = async (fails: boolean) => {
    await Promise.resolve();
    if (fails) {
      throw new Error('write failed');
    }
    leaveSaved();
  };
  return (
    <>
      <Text>form screen</Text>
      <TextInput accessibilityLabel="amount" value={amount} onChangeText={setAmount} />
      <Pressable accessibilityRole="button" accessibilityLabel="load" onPress={() => setLoadedNote('from the record')}>
        <Text>load</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="save"
        onPress={() => save(false).catch(() => undefined)}>
        <Text>save</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="save fails"
        onPress={() => save(true).catch(() => undefined)}>
        <Text>save fails</Text>
      </Pressable>
    </>
  );
};

// The test's own stack stands in for HomeStack: navigationUtils only dispatches through it.
const homeRef = ref as unknown as NavigationContainerRef<HomeStackParamList>;

const mount = async (formParams?: {ready?: boolean}) => {
  await renderInApp(
    <NavigationContainer ref={ref} onReady={() => setNavigationRef(homeRef)}>
      <Stack.Navigator>
        <Stack.Screen name="List" component={List} />
        <Stack.Screen name="Form" component={Form} />
        <Stack.Screen name="Other" component={Other} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => ref.navigate('Form', formParams));
  expect(await screen.findByText('form screen')).toBeTruthy();
};

const route = () => ref.getCurrentRoute()?.name;
// A dialog after another waits out the first one's fade (DialogContext), so it is found, not got.
const press = async (name: string) => {
  const button = await screen.findByRole('button', {name}, {timeout: 2000});
  await fireEvent.press(button);
};
const type = async (value: string) => {
  await fireEvent.changeText(screen.getByLabelText('amount'), value);
};
const back = async () => {
  await act(async () => {
    goBack();
  });
};

it('leaves an untouched form with no question', async () => {
  await mount();
  await back();
  expect(route()).toBe('List');
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
});

it('asks before Back drops a changed form, and stays on Keep editing', async () => {
  await mount();
  await type('120');
  await back();
  expect(screen.getByText('dialog.discardChanges')).toBeTruthy();
  expect(route()).toBe('Form');
  await press('dialog.keepEditing');
  expect(route()).toBe('Form');
  expect(screen.getByDisplayValue('120')).toBeTruthy();
});

it('leaves a changed form on Discard', async () => {
  await mount();
  await type('120');
  await back();
  await press('dialog.discard');
  expect(route()).toBe('List');
});

it('asks on the swipe-back pop and on a replace too', async () => {
  await mount();
  await type('120');
  await act(async () => ref.dispatch(StackActions.pop()));
  expect(screen.getByText('dialog.discardChanges')).toBeTruthy();
  await press('dialog.keepEditing');
  await act(async () => ref.dispatch(StackActions.replace('Other')));
  expect(route()).toBe('Form');
  await press('dialog.discard');
  expect(route()).toBe('Other');
});

it('leaves with no question when the values were edited back to how they opened', async () => {
  await mount();
  await type('120');
  await type('');
  await back();
  expect(route()).toBe('List');
});

it('leaves with no question after a save that went through', async () => {
  await mount();
  await type('120');
  await press('save');
  expect(route()).toBe('List');
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
});

it('keeps asking after a save that failed', async () => {
  await mount();
  await type('120');
  await press('save fails');
  expect(route()).toBe('Form');
  await back();
  expect(screen.getByText('dialog.discardChanges')).toBeTruthy();
});

it('still asks on a changed form after a leave with no form open', async () => {
  await mount();
  await back();
  await act(async () => {
    leaveSaved(); // nothing to leave from here: the stack's first screen stays
  });
  await act(async () => ref.navigate('Form'));
  await type('120');
  await back();
  expect(screen.getByText('dialog.discardChanges')).toBeTruthy();
});

it('takes the opening values once the form has loaded, not at mount', async () => {
  await mount({ready: false});
  await press('load'); // the record arrives while the form is not ready yet
  await act(async () => ref.setParams({ready: true}));
  await back();
  expect(route()).toBe('List');
});
