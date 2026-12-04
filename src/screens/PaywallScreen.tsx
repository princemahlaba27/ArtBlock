import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { usePostHog } from 'posthog-react-native';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  PACKAGE_ANNUAL,
  PACKAGE_LIFETIME,
  PACKAGE_WEEKLY,
  PROD_ID_ANNUAL,
  PROD_ID_LIFETIME,
  PROD_ID_WEEKLY,
} from '../billing/products';
import { PRIVACY_URL, TERMS_URL } from '../constants/Legal';
import { PermissionPrimer } from '../components/PermissionPrimer';
import { TrialIncludedBadge, TrialTimeline } from '../components/TrialInterstitialContent';
import { theme } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';
import { isPreviewDevice } from '../runtime/previewDevice';
import { getTracesCompleted, grantPremium, markPaywallPassed } from '../storage/preferences';

type Props = NativeStackScreenProps<RootStackParamList, 'Paywall'>;
type PlanId = 'weekly' | 'annual';

function purchaseWasCancelled(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as {
    userCancelled?: boolean | null;
    code?: string | number;
    message?: string;
  };
  if (record.userCancelled) return true;
  const code = String(record.code ?? '').toUpperCase();
  const message = String(record.message ?? '').toUpperCase();
  return (
    code.includes('CANCEL') ||
    message.includes('PURCHASE_CANCELLED') ||
    message.includes('USER CANCELLED') ||
    record.code === '1' ||
    record.code === 1
  );
}

function purchaseErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  if (error instanceof Error && error.message) return error.message;
  return 'The purchase did not go through.';
}

export function PaywallScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const posthog = usePostHog();
  const paywallViewed = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [plan, setPlan] = useState<PlanId>('annual');
  const [cameraPrimer, setCameraPrimer] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [purchasing, setPurchasing] = useState(false);
  const [, setPremium] = useState(false);
  const [annualPackage, setAnnualPackage] = useState<PurchasesPackage | null>(null);
  const [weeklyPackage, setWeeklyPackage] = useState<PurchasesPackage | null>(null);
  const [lifetimePackage, setLifetimePackage] = useState<PurchasesPackage | null>(null);
  const [tracesCompleted, setTracesCompleted] = useState(0);
  const [offerModal, setOfferModal] = useState(false);
  const allowLeave = useRef(false);

  useEffect(() => {
    if (paywallViewed.current || !posthog) return;
    paywallViewed.current = true;
    try {
      posthog.capture('paywall_viewed');
    } catch {
      // A placeholder key must not take the screen down.
    }
  }, [posthog]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [count, purchasesModule] = await Promise.all([
        getTracesCompleted(),
        import('react-native-purchases'),
      ]);
      if (!active) return;
      setTracesCompleted(count);
      if (isPreviewDevice()) return;
      if (!purchasesModule.default.isConfigured()) return;
      const offerings = await purchasesModule.default.getOfferings();
      const packages = offerings.current?.availablePackages ?? [];
      const findPackage = (identifier: string, productId: string) =>
        packages.find(
          (item) => item.identifier === identifier || item.product.identifier === productId,
        ) ?? null;
      setAnnualPackage(findPackage(PACKAGE_ANNUAL, PROD_ID_ANNUAL));
      setWeeklyPackage(findPackage(PACKAGE_WEEKLY, PROD_ID_WEEKLY));
      setLifetimePackage(findPackage(PACKAGE_LIFETIME, PROD_ID_LIFETIME));
    })().catch((cause: unknown) => {
      console.warn('Paywall plan prices could not be loaded.', cause);
      if (active) setNotice('Plan prices could not be loaded. Please try again later.');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (allowLeave.current) return;
      if (route.params.hard) {
        event.preventDefault();
        return;
      }
      if (!offerModal) {
        event.preventDefault();
        setOfferModal(true);
      }
    });
    return unsubscribe;
  }, [navigation, offerModal, route.params.hard]);

  const continueAfterPay = () => {
    if (route.params.mode === 'single' && !route.params.imageUri) {
      navigation.replace('Studio');
      return;
    }
    navigation.replace('Trace', route.params);
  };

  const enterTrace = async () => {
    await markPaywallPassed();
    if (permission?.granted || isPreviewDevice()) {
      continueAfterPay();
      return;
    }
    setCameraPrimer(true);
  };

  const purchasePlan = async () => {
    if (purchasing) return;
    setPurchasing(true);
    setNotice(null);
    try {
      if (isPreviewDevice()) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await grantPremium();
        setPremium(true);
        await enterTrace();
        return;
      }

      const selected = plan === 'weekly' ? weeklyPackage : annualPackage;
      if (!selected) {
        throw new Error('No store product');
      }
      const purchases = await import('react-native-purchases');
      const Purchases = purchases.default;
      const result = await Purchases.purchasePackage(selected);
      if (!result.customerInfo.entitlements.active.pro) {
        Alert.alert('Purchase Error', 'ArtBlock Pro is not active on this purchase.');
        return;
      }
      await grantPremium();
      setPremium(true);
      try {
        posthog.capture('subscription_started', { package_id: selected.identifier });
      } catch {
        // A placeholder key must not take the screen down.
      }
      await enterTrace();
    } catch (error) {
      if (purchaseWasCancelled(error)) return;
      Alert.alert('Purchase Error', purchaseErrorMessage(error));
    } finally {
      setPurchasing(false);
    }
  };

  const purchaseLifetime = async () => {
    if (purchasing) return;
    setPurchasing(true);
    setNotice(null);
    try {
      if (isPreviewDevice()) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await grantPremium();
        setPremium(true);
        setOfferModal(false);
        await enterTrace();
        return;
      }
      if (!lifetimePackage) throw new Error('No lifetime store product');
      const purchases = await import('react-native-purchases');
      await purchases.default.purchasePackage(lifetimePackage);
      await grantPremium();
      setPremium(true);
      setOfferModal(false);
      try {
        posthog.capture('lifetime_purchased', { package_id: lifetimePackage.identifier });
      } catch {
        // A placeholder key must not take the screen down.
      }
      await enterTrace();
    } catch (error) {
      if (purchaseWasCancelled(error)) return;
      Alert.alert('Purchase Error', purchaseErrorMessage(error));
    } finally {
      setPurchasing(false);
    }
  };

  const restorePurchases = async () => {
    if (purchasing) return;
    setPurchasing(true);
    setNotice(null);
    try {
      const purchases = await import('react-native-purchases');
      const info = await purchases.default.restorePurchases();
      if (!info.entitlements.active.pro) {
        setNotice('No active purchases were found.');
        return;
      }
      await grantPremium();
      setPremium(true);
      await enterTrace();
    } catch (error) {
      if (purchaseWasCancelled(error)) return;
      setNotice(purchaseErrorMessage(error));
    } finally {
      setPurchasing(false);
    }
  };

  const abandonOffer = () => {
    setOfferModal(false);
    if (tracesCompleted < 2) {
      allowLeave.current = true;
      navigation.goBack();
    }
  };

  const confirmCamera = async () => {
    setCameraPrimer(false);
    if (isPreviewDevice()) {
      continueAfterPay();
      return;
    }
    const result = permission?.granted ? permission : await requestPermission();
    continueAfterPay();
    if (!result.granted) return;
  };

  const choose = (next: PlanId) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setPlan(next);
  };

  const annualPrice = annualPackage ? `${annualPackage.product.priceString} / year` : 'Loading annual price…';
  const weeklyPrice = weeklyPackage
    ? `${weeklyPackage.product.priceString} / week`
    : 'Loading weekly price…';
  const selectedPackage = plan === 'weekly' ? weeklyPackage : annualPackage;

  return (
    <View style={styles.screen}>
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: insets.top + theme.spacing.md, paddingBottom: insets.bottom + theme.spacing.xl },
        ]}
      >
      {!route.params.hard ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
            setOfferModal(true);
          }}
          style={styles.close}
        >
          <Text style={styles.closeText}>Close</Text>
        </Pressable>
      ) : null}
      <Text style={styles.kicker}>Premium</Text>
      <Text style={styles.title}>Keep every idea you spin</Text>
      <Text style={styles.support}>
        Complete 2 traces for free. Unlock the mixer, photo import, and unlimited camera tracing.
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: plan === 'annual' }}
        onPress={() => choose('annual')}
        style={[styles.card, plan === 'annual' && styles.cardOn]}
      >
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Most Popular</Text>
        </View>
        <TrialIncludedBadge />
        <Text style={styles.cardTitle}>Annual</Text>
        <Text style={styles.cardMeta}>Available to eligible accounts.</Text>
        <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>{annualPrice}</Text>
        <TrialTimeline
          annualRenewalPrice={annualPackage ? `${annualPackage.product.priceString} / year` : undefined}
        />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: plan === 'weekly' }}
        onPress={() => choose('weekly')}
        style={[styles.card, plan === 'weekly' && styles.cardOn]}
      >
        <Text style={styles.cardTitle}>Weekly</Text>
        <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>{weeklyPrice}</Text>
        <Text style={styles.cardMeta}>Billed immediately. No free trial.</Text>
      </Pressable>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <View style={styles.spacer} />
      <Pressable
        accessibilityRole="button"
        disabled={purchasing || !selectedPackage}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          void purchasePlan();
        }}
        style={({ pressed }) => [
          styles.primary,
          (purchasing || !selectedPackage) && styles.disabled,
          pressed && !purchasing && selectedPackage && styles.pressed,
        ]}
      >
        <Text style={styles.primaryText}>
          {purchasing
            ? 'Working…'
            : plan === 'annual'
              ? 'Continue with Annual'
              : 'Subscribe weekly'}
        </Text>
      </Pressable>
      <View style={styles.legalRow}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Restore Purchases"
          onPress={() => void restorePurchases()}
        >
          <Text style={styles.legalText}>Restore Purchases</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="link" accessibilityLabel="Terms of Use" onPress={() => void Linking.openURL(TERMS_URL)}>
          <Text style={styles.legalText}>Terms of Use</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="link" accessibilityLabel="Privacy Policy" onPress={() => void Linking.openURL(PRIVACY_URL)}>
          <Text style={styles.legalText}>Privacy Policy</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.secure}>Secure checkout. Cancel anytime.</Text>

      <PermissionPrimer
        visible={cameraPrimer}
        title="Line art on your paper"
        body="ArtBlock uses your camera to project this line art directly onto your paper. Rest the phone on a glass so your hands can draw underneath."
        confirmLabel="Continue"
        onConfirm={() => void confirmCamera()}
        onDismiss={() => setCameraPrimer(false)}
      />
      </ScrollView>
      <Modal
        visible={offerModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!route.params.hard) return;
          setOfferModal(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Hate subscriptions?</Text>
            <Text style={styles.modalSupport}>
              Pay once and own ArtBlock forever. Unlimited AR tracing, no recurring fees.
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={purchasing}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                void purchaseLifetime();
              }}
              style={({ pressed }) => [
                styles.modalPrimary,
                purchasing && styles.disabled,
                pressed && !purchasing && styles.pressed,
              ]}
            >
              <Text style={styles.modalPrimaryText}>
                {purchasing
                  ? 'Working…'
                  : lifetimePackage
                    ? `Purchase forever · ${lifetimePackage.product.priceString}`
                    : 'Loading lifetime price…'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={abandonOffer}
              style={styles.modalSecondary}
            >
              <Text style={styles.modalSecondaryText}>No thanks</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.inkPrimary,
  },
  scroll: {
    flexGrow: 1,
    paddingBottom: theme.spacing.xl,
    paddingHorizontal: theme.spacing.lg,
    gap: theme.spacing.xl,
  },
  legalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  legalText: {
    ...theme.typography.caption,
    color: theme.colors.surfaceMuted,
    textDecorationLine: 'underline',
  },
  close: {
    alignSelf: 'flex-start',
    paddingVertical: theme.spacing.sm,
  },
  closeText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
  },
  kicker: {
    ...theme.typography.caption,
    color: theme.colors.accent,
  },
  title: {
    ...theme.typography.display,
    color: theme.colors.surface,
  },
  support: {
    ...theme.typography.body,
    color: theme.colors.surfaceMuted,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    ...theme.shadows.studioCard,
  },
  cardOn: {
    borderColor: theme.colors.accent,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.accentSoft,
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  badgeText: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
  },
  cardTitle: {
    ...theme.typography.section,
    color: theme.colors.inkPrimary,
  },
  price: {
    ...theme.typography.display,
    color: theme.colors.inkPrimary,
  },
  cardMeta: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  notice: {
    ...theme.typography.body,
    color: theme.colors.surface,
  },
  spacer: {
    flex: 1,
    minHeight: theme.spacing.md,
  },
  primary: {
    minHeight: theme.spacing.xl * 2,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  secure: {
    textAlign: 'center',
    ...theme.typography.caption,
    color: theme.colors.surfaceMuted,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
  disabled: {
    opacity: 0.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: theme.colors.hudDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  modalTitle: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  modalSupport: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  modalPrimary: {
    minHeight: theme.spacing.xl * 2,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  modalSecondary: {
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
  },
  modalSecondaryText: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
});
