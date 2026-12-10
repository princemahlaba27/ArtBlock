import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCameraPermissions } from 'expo-camera';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image as ExpoImage } from 'expo-image';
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
  hasProEntitlement,
} from '../billing/products';
import { PRIVACY_URL, TERMS_URL } from '../constants/Legal';
import { PermissionPrimer } from '../components/PermissionPrimer';
import { TrialIncludedBadge, TrialTimeline } from '../components/TrialInterstitialContent';
import { theme } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';
import { isPreviewDevice } from '../runtime/previewDevice';
import {
  getTracesCompleted,
  grantPremium,
  markOnboardingCompleted,
  markPaywallPassed,
  setFreeTracesRemaining,
} from '../storage/preferences';

type Props = NativeStackScreenProps<RootStackParamList, 'Paywall'>;
type PlanId = 'weekly' | 'annual';

const ONBOARDING_FEATURES = [
  { icon: 'infinite-outline', label: 'Unlimited daily traces' },
  { icon: 'albums-outline', label: 'All 6 prompt themes (Tattoo Flash, Portraits, Dark Fantasy, Animals)' },
  { icon: 'share-outline', label: 'No watermark on TikTok exports' },
] as const;

const TRIAL_STEPS = [
  { icon: 'checkmark-circle-outline', date: 'TODAY', detail: 'Full Pro Access' },
  { icon: 'notifications-outline', date: 'DAY 2', detail: 'Reminder before trial ends' },
  { icon: 'calendar-outline', date: 'DAY 3', detail: 'Trial ends — cancel anytime in Settings' },
] as const;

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

function purchaseErrorMessage(error: unknown, fallback = 'The purchase could not be completed right now. Please try again.'): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message?: unknown }).message ?? '').trim();
    const upper = message.toUpperCase();
    if (
      upper.includes('SINGLETON') ||
      upper.includes('NOT CONFIGURED') ||
      upper.includes('NO STORE PRODUCT') ||
      upper.includes('NO LIFETIME STORE PRODUCT') ||
      upper.includes('NETWORK') ||
      upper.includes('OFFLINE')
    ) {
      return fallback;
    }
    if (message && !upper.includes('ERROR') && message.length < 140) return message;
  }
  return fallback;
}

function formatWeeklyBreakdown(annualPackage: PurchasesPackage | null): string {
  if (!annualPackage) return '$0.58/wk';
  const { price, pricePerWeek, pricePerWeekString, priceString, currencyCode } = annualPackage.product;
  const weeklyValue =
    typeof pricePerWeek === 'number' && Number.isFinite(pricePerWeek) && pricePerWeek > 0
      ? pricePerWeek
      : Number.isFinite(price) && price > 0
        ? price / 52
        : null;

  const trimmedPriceString = priceString.trim();
  const usesComma = /,\d{1,2}(?:\s*[^\d.,\s]+)?$/.test(trimmedPriceString);

  if (weeklyValue !== null) {
    const formattedNumber = usesComma
      ? weeklyValue.toFixed(2).replace('.', ',')
      : weeklyValue.toFixed(2);
    const match = trimmedPriceString.match(/^([^\d-]*)\d[\d\s.,]*([^\d]*)$/);
    const prefix = (match?.[1] ?? '').trim();
    const suffix = (match?.[2] ?? '').trim();
    if (prefix) {
      return `${prefix}${formattedNumber}${suffix ? ` ${suffix}` : ''}/wk`;
    }
    if (suffix) {
      return `${formattedNumber} ${suffix}/wk`;
    }
    return `${currencyCode} ${formattedNumber}/wk`;
  }

  if (pricePerWeekString) {
    const cleaned = pricePerWeekString.replace(/\s+/g, '');
    const normalized = usesComma ? cleaned : cleaned.replace(/,(\d{2})$/, '.$1');
    return `${normalized}/wk`;
  }

  return '$0.58/wk';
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
  const [funnelStep, setFunnelStep] = useState(route.params.flow === 'onboarding' ? 0 : 2);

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
      const configured = await purchasesModule.default.isConfigured();
      if (!configured) return;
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

  const continueAfterPay = async () => {
    if (route.params.flow === 'onboarding' && !route.params.imageUri) {
      try {
        await markOnboardingCompleted();
      } catch (cause: unknown) {
        console.warn('Onboarding completion could not be saved.', cause);
        setNotice('Your setup could not be saved. Please try again.');
        return;
      }
      allowLeave.current = true;
      navigation.reset({ index: 0, routes: [{ name: 'Studio' }] });
      return;
    }
    if (route.params.mode === 'single' && !route.params.imageUri) {
      allowLeave.current = true;
      navigation.reset({ index: 0, routes: [{ name: 'Studio' }] });
      return;
    }
    allowLeave.current = true;
    navigation.replace('Trace', route.params);
  };

  const enterTrace = async () => {
    await markPaywallPassed();
    if (permission?.granted || isPreviewDevice()) {
      await continueAfterPay();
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
      const purchases = await import('react-native-purchases');
      const Purchases = purchases.default;
      const configured = await Purchases.isConfigured();
      if (!configured || !selected) {
        setNotice('Store plans are currently unavailable. Please check your connection and try again.');
        return;
      }
      const result = await Purchases.purchasePackage(selected);
      if (!hasProEntitlement(result.customerInfo)) {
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
      const purchases = await import('react-native-purchases');
      const configured = await purchases.default.isConfigured();
      if (!configured || !lifetimePackage) {
        setOfferModal(false);
        setNotice('Store plans are currently unavailable. Please check your connection and try again.');
        return;
      }
      const result = await purchases.default.purchasePackage(lifetimePackage);
      if (!hasProEntitlement(result.customerInfo)) {
        setOfferModal(false);
        Alert.alert('Purchase Error', 'ArtBlock Pro is not active on this purchase.');
        return;
      }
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
      if (isPreviewDevice()) {
        setNotice('Restore Purchases runs on iOS with an active App Store account.');
        return;
      }
      const purchases = await import('react-native-purchases');
      const configured = await purchases.default.isConfigured();
      if (!configured) {
        setNotice('Restore is unavailable while offline. Please check your connection and try again.');
        return;
      }
      const info = await purchases.default.restorePurchases();
      if (!hasProEntitlement(info)) {
        setNotice('No active purchases were found.');
        return;
      }
      await grantPremium();
      setPremium(true);
      await enterTrace();
    } catch (error) {
      if (purchaseWasCancelled(error)) return;
      setNotice(
        purchaseErrorMessage(error, 'We could not restore purchases right now. Please try again.'),
      );
    } finally {
      setPurchasing(false);
    }
  };

  const abandonOffer = () => {
    setOfferModal(false);
    if (route.params.flow === 'onboarding') {
      void (async () => {
        try {
          await markOnboardingCompleted();
          await setFreeTracesRemaining(2);
          allowLeave.current = true;
          navigation.reset({ index: 0, routes: [{ name: 'Studio' }] });
        } catch (cause: unknown) {
          console.warn('Free-trace onboarding could not be saved.', cause);
          setNotice('Your free traces could not be saved. Please try again.');
        }
      })();
      return;
    }
    if (!route.params.hard || tracesCompleted < 2) {
      allowLeave.current = true;
      if (navigation.canGoBack()) {
        navigation.goBack();
        return;
      }
      navigation.reset({ index: 0, routes: [{ name: 'Studio' }] });
    }
  };

  const confirmCamera = async () => {
    setCameraPrimer(false);
    if (isPreviewDevice()) {
      await continueAfterPay();
      return;
    }
    const result = permission?.granted ? permission : await requestPermission();
    await continueAfterPay();
    if (!result.granted) return;
  };

  const choose = (next: PlanId) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setPlan(next);
  };

  const annualPrice = annualPackage
    ? `${annualPackage.product.priceString} / year`
    : '$29.99/yr';
  const weeklyPrice = weeklyPackage
    ? `${weeklyPackage.product.priceString} / week`
    : '$6.99/wk';
  const annualWeeklyPrice = formatWeeklyBreakdown(annualPackage);
  const annualSavings =
    annualPackage && weeklyPackage && weeklyPackage.product.price > 0
      ? Math.max(
          0,
          Math.round(
            (1 - annualPackage.product.price / (weeklyPackage.product.price * 52)) * 100,
          ),
        )
      : 91;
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
          accessibilityLabel={
            route.params.flow === 'onboarding' && funnelStep === 2
              ? 'Continue with 2 Free Traces'
              : 'Close'
          }
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
            setOfferModal(true);
          }}
          style={[styles.close, route.params.flow === 'onboarding' && styles.closeRight]}
        >
          <Text style={styles.closeText}>
            {route.params.flow === 'onboarding' && funnelStep === 2
              ? 'Continue with 2 Free Traces'
              : 'Close'}
          </Text>
        </Pressable>
      ) : null}
      {route.params.flow === 'onboarding' && funnelStep === 0 ? (
        <View style={styles.funnelStage}>
          <View style={styles.headerCopy}>
            <Text style={styles.kicker}>ARTBLOCK PRO · MADE FOR PAPER</Text>
            <Text style={styles.title}>Draw any reference onto real paper.</Text>
            <Text style={styles.support}>
              Keep the reference on your screen and follow the lines on your page, at your own pace.
            </Text>
          </View>
          <View style={styles.benefits}>
            {ONBOARDING_FEATURES.map((feature) => (
              <View key={feature.label} style={styles.featureCard}>
                <Ionicons
                  name={feature.icon}
                  size={theme.typography.section.fontSize}
                  color={theme.colors.accent}
                />
                <Text style={styles.benefitText}>{feature.label}</Text>
              </View>
            ))}
          </View>
          <View style={styles.spacer} />
          <Pressable
            accessibilityRole="button"
            onPress={() => setFunnelStep(1)}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Continue</Text>
          </Pressable>
        </View>
      ) : null}
      {route.params.flow === 'onboarding' && funnelStep === 1 ? (
        <View style={styles.funnelStage}>
          <View style={styles.headerCopy}>
            <Text style={styles.kicker}>YOUR FIRST THREE DAYS</Text>
            <Text style={styles.title}>Try Pro with a clear timeline.</Text>
            <Text style={styles.support}>
              Start with full access. You can cancel any time before the trial ends.
            </Text>
          </View>
          <View style={styles.funnelTimeline}>
            {TRIAL_STEPS.map((step, index) => (
              <View key={step.date} style={styles.funnelTimelineItem}>
                <View style={styles.funnelTimelineRow}>
                  <View style={styles.funnelMarker}>
                    <Ionicons
                      name={step.icon}
                      size={theme.typography.section.fontSize}
                      color={theme.colors.accent}
                    />
                  </View>
                  <View style={styles.funnelStepCopy}>
                    <Text style={styles.funnelDate}>{step.date}</Text>
                    <Text style={styles.funnelDetail}>{step.detail}</Text>
                  </View>
                </View>
                {index < TRIAL_STEPS.length - 1 ? <View style={styles.timelineRule} /> : null}
              </View>
            ))}
          </View>
          <View style={styles.spacer} />
          <Pressable
            accessibilityRole="button"
            onPress={() => setFunnelStep(2)}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>See Plans</Text>
          </Pressable>
        </View>
      ) : null}
      {route.params.flow !== 'onboarding' || funnelStep === 2 ? (
        <>
      <ExpoImage
        accessibilityIgnoresInvertColors
        source={require('../../assets/onboarding/finished-sketchbook.jpg')}
        style={styles.paywallHero}
        contentFit="cover"
        transition={250}
      />
      <View style={styles.headerCopy}>
        <Text style={styles.kicker}>ARTBLOCK PRO</Text>
        <Text style={styles.title}>Keep every idea you spin</Text>
        <Text style={styles.support}>
          Choose the plan that gives you room to keep making.
        </Text>
      </View>
      <View style={styles.benefits}>
        <Text style={styles.benefitsTitle}>ArtBlock Pro includes</Text>
        {ONBOARDING_FEATURES.map(
          (benefit) => (
            <View key={benefit.label} style={styles.benefitRow}>
              <Ionicons
                name={benefit.icon}
                size={theme.typography.body.fontSize}
                color={theme.colors.accent}
              />
              <Text style={styles.benefitText}>{benefit.label}</Text>
            </View>
          ),
        )}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: plan === 'annual' }}
        onPress={() => choose('annual')}
        style={[styles.card, plan === 'annual' && styles.cardOn]}
      >
        <View style={styles.planCardTop}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Most Popular</Text>
          </View>
          <View style={[styles.selectedMark, plan === 'annual' && styles.selectedMarkOn]}>
            {plan === 'annual' ? (
              <Ionicons name="checkmark" size={theme.typography.body.fontSize} color={theme.colors.surface} />
            ) : null}
          </View>
        </View>
        <TrialIncludedBadge />
        <Text style={styles.cardTitle}>Annual</Text>
        <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>{annualPrice}</Text>
        <View style={styles.priceAnchor}>
          <Text style={styles.priceEquivalent}>{annualWeeklyPrice}</Text>
          <View style={styles.savingsBadge}>
            <Text style={styles.savingsText}>Save {annualSavings}%</Text>
          </View>
        </View>
        <Text style={styles.eligibilityNote}>3-day free trial available to eligible accounts.</Text>
        <Text style={styles.renewalDisclosure}>
          Includes 3-day free trial, then auto-renews at {annualPrice}. Cancel anytime.
        </Text>
        <TrialTimeline
          annualRenewalPrice={annualPrice}
        />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: plan === 'weekly' }}
        onPress={() => choose('weekly')}
        style={[styles.card, plan === 'weekly' && styles.cardOn]}
      >
        <View style={styles.planTitleRow}>
          <Text style={styles.cardTitle}>Weekly</Text>
          <View style={[styles.selectedMark, plan === 'weekly' && styles.selectedMarkOn]}>
            {plan === 'weekly' ? (
              <Ionicons name="checkmark" size={theme.typography.body.fontSize} color={theme.colors.surface} />
            ) : null}
          </View>
        </View>
        <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>{weeklyPrice}</Text>
        <Text style={styles.cardMeta}>Billed immediately. No free trial. Cancel anytime.</Text>
      </Pressable>

      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <View style={styles.spacer} />
      <Pressable
        accessibilityRole="button"
        disabled={purchasing}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          void purchasePlan();
        }}
        style={({ pressed }) => [
          styles.primary,
          purchasing && styles.disabled,
          pressed && !purchasing && styles.pressed,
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
          style={styles.legalAction}
        >
          <Text style={styles.legalText}>Restore Purchases</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="link"
          accessibilityLabel="Terms of Use"
          onPress={() =>
            void Linking.openURL(TERMS_URL).catch(() =>
              setNotice('Terms of Use could not be opened right now.'),
            )
          }
          style={styles.legalAction}
        >
          <Text style={styles.legalText}>Terms of Use</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="link"
          accessibilityLabel="Privacy Policy"
          onPress={() =>
            void Linking.openURL(PRIVACY_URL).catch(() =>
              setNotice('Privacy Policy could not be opened right now.'),
            )
          }
          style={styles.legalAction}
        >
          <Text style={styles.legalText}>Privacy Policy</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.secure}>Secure checkout. Cancel anytime.</Text>
      </>
      ) : null}

      <PermissionPrimer
        visible={cameraPrimer}
        title="Line art on your paper"
        body="ArtBlock uses your camera to project this line art directly onto your paper. Rest the phone on a glass so your hands can draw underneath."
        confirmLabel="Continue"
        onConfirm={() => void confirmCamera()}
        onDismiss={() => {
          setCameraPrimer(false);
          void continueAfterPay();
        }}
      />
      </ScrollView>
      <Modal
        visible={offerModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (route.params.hard) return;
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
                    : 'Purchase forever · $49.99 one-time'}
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
    backgroundColor: theme.colors.background,
  },
  scroll: {
    flexGrow: 1,
    paddingBottom: theme.spacing.xl,
    paddingHorizontal: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  headerCopy: {
    gap: theme.spacing.xs,
  },
  legalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  legalAction: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xs,
  },
  legalText: {
    ...theme.typography.caption,
    lineHeight: theme.spacing.md,
    color: theme.colors.inkPrimary,
    textDecorationLine: 'underline',
  },
  close: {
    alignSelf: 'flex-start',
    paddingVertical: theme.spacing.sm,
  },
  closeRight: {
    alignSelf: 'flex-end',
  },
  closeText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkSecondary,
  },
  kicker: {
    ...theme.typography.caption,
    color: theme.colors.accent,
  },
  title: {
    ...theme.typography.display,
    color: theme.colors.inkPrimary,
  },
  support: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  benefits: {
    gap: theme.spacing.sm,
  },
  funnelStage: {
    flexGrow: 1,
    gap: theme.spacing.lg,
  },
  benefitsTitle: {
    ...theme.typography.section,
    color: theme.colors.inkPrimary,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  featureCard: {
    minHeight: theme.spacing.xl * 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  benefitText: {
    flex: 1,
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  funnelTimeline: {
    gap: theme.spacing.md,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
  },
  funnelTimelineItem: {
    gap: theme.spacing.xs,
  },
  funnelTimelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  funnelMarker: {
    width: theme.spacing.xl + theme.spacing.xs,
    height: theme.spacing.xl + theme.spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.accentSoft,
  },
  funnelStepCopy: {
    flex: 1,
    gap: theme.spacing.xs,
  },
  funnelDate: {
    ...theme.typography.caption,
    color: theme.colors.accent,
  },
  funnelDetail: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  timelineRule: {
    width: 1,
    height: theme.spacing.md,
    marginLeft: theme.spacing.md + theme.spacing.xs,
    backgroundColor: theme.colors.border,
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
    borderWidth: 2,
    backgroundColor: theme.colors.accentSoft,
  },
  planCardTop: {
    minHeight: theme.spacing.xl + theme.spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  planTitleRow: {
    minHeight: theme.spacing.xl + theme.spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectedMark: {
    width: theme.spacing.xl,
    height: theme.spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
  },
  selectedMarkOn: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accent,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.accent,
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  badgeText: {
    ...theme.typography.caption,
    color: theme.colors.surface,
  },
  cardTitle: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  paywallHero: {
    width: '100%',
    height: theme.spacing.xl * 5 + theme.spacing.md,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surfaceMuted,
  },
  price: {
    ...theme.typography.display,
    color: theme.colors.inkPrimary,
  },
  priceAnchor: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  priceEquivalent: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkSecondary,
  },
  savingsBadge: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs / 2,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.accent,
  },
  savingsText: {
    ...theme.typography.caption,
    color: theme.colors.surface,
  },
  cardMeta: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  renewalDisclosure: {
    ...theme.typography.caption,
    lineHeight: theme.spacing.md + 2,
    color: theme.colors.inkPrimary,
    textTransform: 'none',
  },
  eligibilityNote: {
    ...theme.typography.caption,
    lineHeight: theme.spacing.md + 2,
    color: theme.colors.inkSecondary,
    textTransform: 'none',
  },
  notice: {
    ...theme.typography.body,
    color: theme.colors.inkPrimary,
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
    color: theme.colors.surface,
  },
  secure: {
    textAlign: 'center',
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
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
    color: theme.colors.surface,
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
