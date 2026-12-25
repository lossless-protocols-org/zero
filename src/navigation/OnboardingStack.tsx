import React, {useEffect, useMemo, useState} from 'react';
import {Linking, StyleSheet, View} from 'react-native';
import {PersonalizeScreen} from '../features/onboarding/screens/PersonalizeScreen';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import type {OnboardingStackParamList} from './types';
import {PickCategoriesScreen} from '../features/onboarding/screens/PickCategoriesScreen';
import {ChooseCurrencyScreen} from '../features/onboarding/screens/ChooseCurrencyScreen';
import {WelcomeScreen} from '../features/onboarding/screens/WelcomeScreen';
import {ExistingUserScreen} from '../features/onboarding/screens/ExistingUserScreen';
import {QuickAddSheet} from '../features/widgets/quickAdd/QuickAddSheet';
import type {QuickAddHost} from '../features/widgets/quickAdd/host';
import type {QuickAddKind} from '../features/widgets/quickAdd/useQuickAdd';
import {appendErrorLog} from '../platform/errorLog';

const screenOptions = {
  headerShown: false,
};

const Stack = createNativeStackNavigator<OnboardingStackParamList>();

/** zero://quick, with or without its query; every other link is left alone. */
const QUICK_LINK = /^zero:\/\/quick(?:[/?#]|$)/i;
const INCOME_KIND = /[?&]kind=income(?:&|#|$)/i;

/** The launch link is shown once per run, not again each time onboarding mounts. */
let launchLinkTaken = false;

/**
 * Fix run F1, F13 (I-301, ruling A10): before onboarding, zero:// links are off (App.tsx), so on
 * iOS a widget tap (zero://quick) only opened Welcome. As Android's own window does, the quick-add
 * sheet now says "Open zero once to finish setting up." over Welcome. It listens only while
 * onboarding is mounted, for a cold start's link and for links that arrive later; once onboarded,
 * the app's linking takes zero://quick to the real sheet.
 */
const QuickLinkBeforeOnboarding = () => {
  const [kind, setKind] = useState<QuickAddKind | null>(null);

  useEffect(() => {
    let cancelled = false;
    const take = (url: string | null | undefined) => {
      if (!cancelled && url && QUICK_LINK.test(url)) {
        setKind(INCOME_KIND.test(url) ? 'income' : 'expense');
      }
    };
    if (!launchLinkTaken) {
      launchLinkTaken = true;
      Linking.getInitialURL()
        .then(take)
        .catch((error: unknown) => appendErrorLog(error, false));
    }
    const subscription = Linking.addEventListener('url', ({url}) => take(url));
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

  // Inside zero already: "Open zero" and Close both put the card away, back to Welcome.
  const host = useMemo<QuickAddHost>(
    () => ({
      close: () => setKind(null),
      openFull: () => setKind(null),
      dimLeaving: () => undefined,
      drawsScrim: true,
    }),
    [],
  );

  if (!kind) {
    return null;
  }
  return (
    <View style={StyleSheet.absoluteFill}>
      <QuickAddSheet kind={kind} categoryId="" ready={false} host={host} />
    </View>
  );
};

// O1 (design audit 2026-12): the first step is Welcome; a Splash before it repeated its "Get started".

export const OnboardingStack = () => {
  return (
    <>
      <Stack.Navigator screenOptions={screenOptions}>
        <Stack.Screen name="WelcomeScreen" component={WelcomeScreen} />
        <Stack.Screen name="ExistingUserScreen" component={ExistingUserScreen} />
        <Stack.Screen name="PersonalizeScreen" component={PersonalizeScreen} />
        <Stack.Screen name="PickCategoriesScreen" component={PickCategoriesScreen} />
        <Stack.Screen name="ChooseCurrencyScreen" component={ChooseCurrencyScreen} />
      </Stack.Navigator>
      <QuickLinkBeforeOnboarding />
    </>
  );
};
