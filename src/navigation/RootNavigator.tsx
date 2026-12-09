import {
  NavigationContainer,
  DefaultTheme,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import type { RootStackParamList } from './types';
import { ARCameraTraceScreen } from '../screens/ARCameraTraceScreen';
import { CanvasBuilderScreen } from '../screens/CanvasBuilderScreen';
import { MySketchbookScreen } from '../screens/MySketchbookScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
import { PaywallScreen } from '../screens/PaywallScreen';
import { SketchRevealScreen } from '../screens/SketchRevealScreen';
import { InstantStudioScreen } from '../screens/InstantStudioScreen';
import { ScreenTraceScreen } from '../screens/ScreenTraceScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { TrialInterstitialScreen } from '../screens/TrialInterstitialScreen';
import { colors, fonts } from '../theme/colors';
import { hasCompletedOnboarding } from '../storage/preferences';

const Stack = createNativeStackNavigator<RootStackParamList>();

const theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.canvas,
    card: colors.canvas,
    text: colors.ink,
    border: colors.stroke,
    primary: colors.brand,
  },
};

const routeNames: (keyof RootStackParamList)[] = [
  'Welcome',
  'Studio',
  'Settings',
  'Canvas',
  'TrialInterstitial',
  'Paywall',
  'Trace',
  'ScreenTrace',
  'Reveal',
  'Sketchbook',
];

function isRouteName(name: string | undefined): name is keyof RootStackParamList {
  return routeNames.some((route) => route === name);
}

export default function RootNavigator() {
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const [initialRoute, setInitialRoute] = useState<keyof RootStackParamList | null>(null);
  const [routeName, setRouteName] = useState<keyof RootStackParamList>('Welcome');

  useEffect(() => {
    let active = true;
    hasCompletedOnboarding()
      .then((completed) => {
        if (!active) return;
        const next: keyof RootStackParamList = completed ? 'Studio' : 'Welcome';
        setRouteName(next);
        setInitialRoute(next);
      })
      .catch((error: unknown) => {
        console.warn('Onboarding flag could not be read.', error);
        if (!active) return;
        setRouteName('Welcome');
        setInitialRoute('Welcome');
      });
    return () => {
      active = false;
    };
  }, []);

  const syncRoute = () => {
    const name = navigationRef.getCurrentRoute()?.name;
    if (isRouteName(name)) setRouteName(name);
  };

  if (initialRoute === null) {
    return (
      <View style={styles.boot}>
        <StatusBar style="dark" />
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  const lightStatus = routeName === 'Trace';

  return (
    <NavigationContainer ref={navigationRef} theme={theme} onReady={syncRoute} onStateChange={syncRoute}>
      <StatusBar style={lightStatus ? 'light' : 'dark'} />
      <Stack.Navigator
        initialRouteName={initialRoute}
        screenOptions={{
          headerStyle: { backgroundColor: colors.canvas },
          headerTintColor: colors.ink,
          headerTitleStyle: { fontFamily: fonts.headingBold },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.canvas },
        }}
      >
        <Stack.Screen
          name="Welcome"
          component={OnboardingScreen}
          options={{ headerShown: false, animation: 'fade' }}
        />
        <Stack.Screen name="Studio" component={InstantStudioScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Canvas" component={CanvasBuilderScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="TrialInterstitial"
          component={TrialInterstitialScreen}
          options={{ headerShown: false, animation: 'fade' }}
        />
        <Stack.Screen
          name="Paywall"
          component={PaywallScreen}
          options={{ title: 'Your plan', headerShown: false }}
        />
        <Stack.Screen
          name="Trace"
          component={ARCameraTraceScreen}
          options={{ headerShown: false, animation: 'fade' }}
        />
        <Stack.Screen
          name="ScreenTrace"
          component={ScreenTraceScreen}
          options={{ headerShown: false, animation: 'fade' }}
        />
        <Stack.Screen
          name="Reveal"
          component={SketchRevealScreen}
          options={{ headerShown: false, animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="Sketchbook"
          component={MySketchbookScreen}
          options={{ title: 'My Sketchbook' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.canvas,
  },
});
