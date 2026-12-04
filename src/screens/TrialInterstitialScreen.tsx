import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrialInterstitialContent } from '../components/TrialInterstitialContent';
import { theme } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'TrialInterstitial'>;

export function TrialInterstitialScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const allowLeave = useRef(false);

  useEffect(() => {
    if (!route.params.hard) return;
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (allowLeave.current) return;
      event.preventDefault();
    });
    return unsubscribe;
  }, [navigation, route.params.hard]);

  const continueToPaywall = () => {
    allowLeave.current = true;
    navigation.replace('Paywall', route.params);
  };

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: insets.top + theme.spacing.xl,
          paddingBottom: insets.bottom + theme.spacing.xl,
        },
      ]}
    >
      <TrialInterstitialContent
        onContinue={continueToPaywall}
        onSkip={route.params.hard ? undefined : () => navigation.goBack()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
    backgroundColor: theme.colors.background,
  },
});
