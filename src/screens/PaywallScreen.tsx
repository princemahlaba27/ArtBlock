import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { usePostHog } from 'posthog-react-native';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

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
import type { RootStackParamList } from '../navigation/types';
import { askNotificationPermission, scheduleReminder } from '../permissions/reminders';
import { isPreviewDevice } from '../runtime/previewDevice';
import { getTracesCompleted, grantPremium, markPaywallPassed } from '../storage/preferences';
import { colors, fonts, layout, shadow } from '../theme/colors';

type Props = NativeStackScreenProps<RootStackParamList, 'Paywall'>;
type PlanId = 'weekly' | 'annual';

const TRIAL_REMINDER_SECONDS = 24 * 60 * 60;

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

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function TactilePressable({
  children,
  style,
  onPress,
  delay = 0,
  ...pressableProps
}: {
  children: React.ReactNode;
  style?: Parameters<typeof Pressable>[0]['style'];
  onPress: () => void;
  delay?: number;
  [key: string]: unknown;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View entering={FadeInUp.delay(delay).duration(320)} style={animatedStyle}>
      <AnimatedPressable
        {...(pressableProps as object)}
        onPressIn={() => {
          scale.value = withSpring(0.97, { damping: 15, stiffness: 300 });
        }}
        onPressOut={() => {
          scale.value = withSpring(1, { damping: 15, stiffness: 300 });
        }}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          onPress();
        }}
        style={style}
      >
        {children}
      </AnimatedPressable>
    </Animated.View>
  );
}

export function PaywallScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const posthog = usePostHog();
  const paywallViewed = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [plan, setPlan] = useState<PlanId>('annual');
  const [remind, setRemind] = useState(false);
  const [primer, setPrimer] = useState(false);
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
    })().catch(() => undefined);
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

  const onRemind = (next: boolean) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    if (!next) {
      setRemind(false);
      setNotice(null);
      return;
    }
    setPrimer(true);
  };

  const confirmReminder = async () => {
    setPrimer(false);
    const granted = await askNotificationPermission();
    if (!granted) {
      setRemind(false);
      setNotice('Reminders stay off until you allow them.');
      return;
    }
    await scheduleReminder({
      seconds: TRIAL_REMINDER_SECONDS,
      title: 'Your free trial ends soon',
      body: 'Your ArtBlock trial finishes in 2 days. You can cancel anytime.',
    });
    setRemind(true);
    setNotice('We’ll remind you 2 days before the trial ends.');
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
    if (next === 'weekly') {
      setRemind(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 12 }]}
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

      <TactilePressable
        accessibilityRole="button"
        accessibilityState={{ selected: plan === 'annual' }}
        onPress={() => choose('annual')}
        style={[styles.card, plan === 'annual' && styles.cardOn]}
        delay={45}
      >
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Most Popular</Text>
        </View>
        <Text style={styles.cardTitle}>Annual</Text>
        <Text style={styles.price}>{annualPackage?.product.priceString ?? 'Loading price…'}</Text>
        <Text style={styles.cardMeta}>3-day free trial, then billed annually</Text>
      </TactilePressable>

      <TactilePressable
        accessibilityRole="button"
        accessibilityState={{ selected: plan === 'weekly' }}
        onPress={() => choose('weekly')}
        style={[styles.card, plan === 'weekly' && styles.cardOn]}
        delay={90}
      >
        <Text style={styles.cardTitle}>Weekly</Text>
        <Text style={styles.price}>{weeklyPackage?.product.priceString ?? 'Loading price…'}</Text>
        <Text style={styles.cardMeta}>Billed immediately. No free trial.</Text>
      </TactilePressable>

      {plan === 'annual' ? (
        <View style={styles.remindRow}>
          <View style={styles.remindCopy}>
            <Text style={styles.remindTitle}>Remind me before it ends</Text>
            <Text style={styles.remindBody}>
              We’ll send an alert 48 hours before your trial finishes so you’re always in control.
              No hidden charges. Cancel anytime with a tap.
            </Text>
          </View>
          <Switch
            value={remind}
            onValueChange={onRemind}
            trackColor={{ false: '#D1D1D6', true: colors.brand }}
            thumbColor={colors.white}
            accessibilityLabel="Remind me before the trial ends"
          />
        </View>
      ) : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <View style={styles.spacer} />
      <TactilePressable
        accessibilityRole="button"
        disabled={purchasing}
        onPress={() => {
          void purchasePlan();
        }}
        style={[styles.primary, purchasing && styles.disabled]}
        delay={135}
      >
        <Text style={styles.primaryText}>
          {purchasing
            ? 'Working…'
            : plan === 'annual'
              ? 'Start 3-day free trial'
              : 'Subscribe weekly'}
        </Text>
      </TactilePressable>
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
        visible={primer}
        title="A reminder before it renews"
        body="Get a note 2 days before your free trial ends. This stays on your phone."
        confirmLabel="Allow reminders"
        onConfirm={() => void confirmReminder()}
        onDismiss={() => {
          setPrimer(false);
          setRemind(false);
        }}
      />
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
    backgroundColor: colors.paywall,
  },
  scroll: {
    flexGrow: 1,
    paddingBottom: 40,
    paddingHorizontal: 20,
  },
  legalRow: {
    marginTop: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  legalText: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: '#8E8E93',
    textDecorationLine: 'underline',
  },
  close: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
  },
  closeText: {
    fontFamily: fonts.headingBold,
    fontSize: 16,
    color: colors.white,
  },
  kicker: {
    marginTop: 8,
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.brand,
  },
  title: {
    marginTop: 8,
    fontFamily: fonts.heading,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.6,
    color: colors.white,
  },
  support: {
    marginTop: 8,
    marginBottom: 18,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: '#C7C7CC',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: layout.cardRadius,
    borderWidth: 2,
    borderColor: colors.card,
    padding: 18,
    marginBottom: 12,
    ...shadow,
  },
  cardOn: {
    borderColor: colors.brand,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.brand,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  badgeText: {
    fontFamily: fonts.headingBold,
    fontSize: 12,
    color: colors.white,
    letterSpacing: 0.3,
  },
  cardTitle: {
    fontFamily: fonts.headingBold,
    fontSize: 18,
    color: colors.ink,
  },
  price: {
    marginTop: 4,
    fontFamily: fonts.heading,
    fontSize: 28,
    letterSpacing: -0.5,
    color: colors.ink,
  },
  cardMeta: {
    marginTop: 4,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
  },
  remindRow: {
    marginTop: 4,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: layout.cardRadius,
    padding: 16,
    ...shadow,
  },
  remindCopy: {
    flex: 1,
  },
  remindTitle: {
    fontFamily: fonts.headingBold,
    fontSize: 16,
    color: colors.ink,
  },
  remindBody: {
    marginTop: 4,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
  },
  notice: {
    marginTop: 10,
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.white,
  },
  spacer: {
    flex: 1,
    minHeight: 16,
  },
  primary: {
    height: layout.pillHeight,
    borderRadius: layout.pillRadius,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: colors.white,
    fontFamily: fonts.headingBold,
    fontSize: 16,
  },
  secure: {
    marginTop: 12,
    textAlign: 'center',
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: '#C7C7CC',
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
  disabled: {
    opacity: 0.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 20, 20, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EAE6DF',
    padding: 24,
  },
  modalTitle: {
    fontFamily: fonts.heading,
    fontSize: 28,
    lineHeight: 34,
    color: '#141414',
  },
  modalSupport: {
    marginTop: 8,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: '#6E6A63',
  },
  modalPrimary: {
    height: layout.pillHeight,
    borderRadius: layout.pillRadius,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  modalPrimaryText: {
    color: '#FFFFFF',
    fontFamily: fonts.headingBold,
    fontSize: 16,
  },
  modalSecondary: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  modalSecondaryText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: '#6E6A63',
  },
});
