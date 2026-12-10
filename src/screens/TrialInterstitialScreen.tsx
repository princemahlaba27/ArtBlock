import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PROD_ID_ANNUAL } from '../billing/products';
import { TrialInterstitialContent } from '../components/TrialInterstitialContent';
import { theme } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';
import { isPreviewDevice } from '../runtime/previewDevice';

type Props = NativeStackScreenProps<RootStackParamList, 'TrialInterstitial'>;

export function TrialInterstitialScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const allowLeave = useRef(false);
  const [annualRenewalPrice, setAnnualRenewalPrice] = useState<string>();

  useEffect(() => {
    let active = true;
    void (async () => {
      if (isPreviewDevice()) {
        if (active) setAnnualRenewalPrice('$29.99 / year');
        return;
      }
      const purchases = await import('react-native-purchases');
      const configured = await purchases.default.isConfigured();
      if (!configured) return;
      const offerings = await purchases.default.getOfferings();
      const annual = offerings.current?.availablePackages.find(
        (item) => item.product.identifier === PROD_ID_ANNUAL,
      );
      if (!annual) throw new Error('Annual plan is unavailable');
      if (active) setAnnualRenewalPrice(`${annual.product.priceString} / year`);
    })().catch((cause: unknown) => {
      console.warn('Annual plan price could not be loaded for the trial timeline.', cause);
    });
    return () => {
      active = false;
    };
  }, []);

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
        onSkip={
          route.params.hard
            ? undefined
            : () => {
                if (navigation.canGoBack()) {
                  navigation.goBack();
                  return;
                }
                navigation.replace('Studio');
              }
        }
        annualRenewalPrice={annualRenewalPrice}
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
