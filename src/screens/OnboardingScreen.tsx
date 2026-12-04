import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import { usePostHog } from 'posthog-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Linking,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PROD_ID_ANNUAL, PROD_ID_WEEKLY } from '../billing/products';
import {
  TrialIncludedBadge,
  TrialInterstitialContent,
  TrialTimeline,
} from '../components/TrialInterstitialContent';
import { PRIVACY_URL, TERMS_URL } from '../constants/Legal';
import { theme } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';
import { isPreviewDevice } from '../runtime/previewDevice';
import { grantPremium } from '../storage/preferences';

const ONBOARDING_COMPLETED_KEY = '@artblock_onboarding_completed';

const PAYWALL_PHOTO = 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?q=80&w=800';
const LOADER_START = 'Analyzing your profile...';
const LOADER_READY =
  'Your Custom Studio is Ready. 85% of beginners using this setup complete their first aesthetic trace in under 10 minutes.';

const GOALS = ['Learn to draw', 'Do Pinterest/TikTok trends', 'Cure art block'] as const;
const SKILLS = ['Complete Beginner', 'I doodle occasionally', 'Advanced Artist'] as const;
const SURFACES = ['Sketchbook', 'Plain Paper', 'Canvas', 'Digital'] as const;

type PlanId = 'annual' | 'weekly';
type Props = NativeStackScreenProps<RootStackParamList, 'Welcome'>;

const PLANS: { id: PlanId; name: string; detail: string; badge?: string }[] = [
  {
    id: 'annual',
    name: 'Annual',
    detail: '3-day free trial for eligible accounts.',
    badge: 'Most Popular',
  },
  {
    id: 'weekly',
    name: 'Weekly',
    detail: 'Billed immediately. No free trial.',
  },
];

function SpinningRing() {
  const turn = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [turn]);

  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return <Animated.View accessibilityLabel="Loading" style={[styles.ring, { transform: [{ rotate }] }]} />;
}

export function OnboardingScreen({ navigation }: Props) {
  const posthog = usePostHog();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const scroller = useRef<ScrollView>(null);
  const pageRef = useRef(0);
  const goalRef = useRef<string | null>(null);
  const skillRef = useRef<string | null>(null);
  const surfaceRef = useRef<string | null>(null);
  const moving = useRef(false);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [page, setPage] = useState(0);
  const [goal, setGoal] = useState<string | null>(null);
  const [skill, setSkill] = useState<string | null>(null);
  const [surface, setSurface] = useState<string | null>(null);
  const [loaderCopy, setLoaderCopy] = useState(LOADER_START);
  const [plan, setPlan] = useState<PlanId>('annual');
  const [purchasing, setPurchasing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [trialInterstitial, setTrialInterstitial] = useState(false);
  const [trialAccepted, setTrialAccepted] = useState(false);
  const [prices, setPrices] = useState<Record<PlanId, string>>({
    annual: 'Loading annual price…',
    weekly: 'Loading weekly price…',
  });
  const [pricingReady, setPricingReady] = useState(false);

  const width = frame.width;
  const paywall = page === 5;
  const loader = page === 4;
  const continueLocked =
    (page === 1 && !goal) ||
    (page === 2 && !skill) ||
    (page === 3 && !surface);
  const pillLabel = paywall
    ? plan === 'annual'
      ? 'Continue with Annual'
      : 'Subscribe weekly'
    : 'Continue';

  const clamp = (index: number) => {
    if (!goalRef.current && index > 1) return 1;
    if (!skillRef.current && index > 2) return 2;
    if (!surfaceRef.current && index > 3) return 3;
    return Math.min(trialAccepted ? 5 : 4, Math.max(0, index));
  };

  const showPage = (next: number) => {
    pageRef.current = next;
    setPage(next);
  };

  const goTo = (index: number) => {
    const next = clamp(index);
    moving.current = true;
    showPage(next);
    scroller.current?.scrollTo({ x: width * next, animated: false });
    requestAnimationFrame(() => {
      moving.current = false;
    });
  };

  useEffect(() => {
    try {
      posthog.capture('onboarding_step_viewed', { step: page });
      if (page === 5) posthog.capture('paywall_viewed');
    } catch {
      // A placeholder key must not take the screen down.
    }
  }, [page, posthog]);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (isPreviewDevice()) {
        if (active) {
          setPrices({ annual: '$29.99 / year', weekly: '$4.99 / week' });
          setPricingReady(true);
        }
        return;
      }
      const purchases = await import('react-native-purchases');
      if (!purchases.default.isConfigured()) {
        throw new Error('Purchases is not configured');
      }
      const offerings = await purchases.default.getOfferings();
      const availablePackages = offerings.current?.availablePackages ?? [];
      const annual = availablePackages.find((item) => item.product.identifier === PROD_ID_ANNUAL);
      const weekly = availablePackages.find((item) => item.product.identifier === PROD_ID_WEEKLY);
      if (!annual || !weekly) throw new Error('Annual or weekly plan is unavailable');
      if (active) {
        setPrices({
          annual: `${annual.product.priceString} / year`,
          weekly: `${weekly.product.priceString} / week`,
        });
        setPricingReady(true);
      }
    })().catch((cause: unknown) => {
      console.warn('Subscription prices could not be loaded.', cause);
      if (active) setNotice('Plan pricing could not be loaded. Please try again later.');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (page !== 4 || !width) return;
    setLoaderCopy(LOADER_START);
    const copyTimer = setTimeout(() => setLoaderCopy(LOADER_READY), 1500);
    const advanceTimer = setTimeout(() => {
      setTrialInterstitial(true);
    }, 3000);
    return () => {
      clearTimeout(copyTimer);
      clearTimeout(advanceTimer);
    };
  }, [page, width]);

  const onMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width || moving.current) return;
    const next = clamp(Math.round(event.nativeEvent.contentOffset.x / width));
    if (next * width !== event.nativeEvent.contentOffset.x) {
      scroller.current?.scrollTo({ x: width * next, animated: false });
    }
    showPage(next);
  };

  const chooseGoal = (name: string) => {
    goalRef.current = name;
    setGoal(name);
    void Haptics.selectionAsync().catch(() => undefined);
  };

  const chooseSkill = (name: string) => {
    skillRef.current = name;
    setSkill(name);
    void Haptics.selectionAsync().catch(() => undefined);
  };

  const chooseSurface = (name: string) => {
    surfaceRef.current = name;
    setSurface(name);
    void Haptics.selectionAsync().catch(() => undefined);
  };

  const choosePlan = (next: PlanId) => {
    setPlan(next);
    void Haptics.selectionAsync().catch(() => undefined);
  };

  const leaveToStudio = async () => {
    try {
      await AsyncStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true');
    } catch (error) {
      console.warn('Onboarding completion was not saved.', error);
    }
    navigation.reset({ index: 0, routes: [{ name: 'Studio' }] });
  };

  const finishPaywall = async () => {
    if (purchasing) return;
    setPurchasing(true);
    setNotice(null);
    try {
      if (isPreviewDevice()) {
        await grantPremium();
        await leaveToStudio();
        return;
      }
      const productId = plan === 'weekly' ? PROD_ID_WEEKLY : PROD_ID_ANNUAL;
      try {
        const purchases = await import('react-native-purchases');
        const Purchases = purchases.default;
        const offerings = await Purchases.getOfferings();
        const selected = offerings.current?.availablePackages.find((item) => item.product.identifier === productId);
        if (!selected) throw new Error('No store product');
        await Purchases.purchasePackage(selected);
        try {
          posthog.capture('subscription_started', { package_id: selected.identifier });
        } catch {
          // A placeholder key must not take the screen down.
        }
        await grantPremium();
        await leaveToStudio();
      } catch {
        setNotice('The purchase did not go through.');
      }
    } catch {
      setNotice('The purchase did not go through.');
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
        setNotice('Restore Purchases is available with your App Store account.');
        return;
      }
      const purchases = await import('react-native-purchases');
      const info = await purchases.default.restorePurchases();
      if (Object.keys(info.entitlements.active).length > 0) {
        await grantPremium();
        await leaveToStudio();
        return;
      }
      setNotice('No active ArtBlock Pro purchase was found.');
    } catch (cause: unknown) {
      console.warn('Restore Purchases could not be completed.', cause);
      setNotice('Restore Purchases could not be completed.');
    } finally {
      setPurchasing(false);
    }
  };

  const onPrimary = () => {
    const current = pageRef.current;
    if (current === 5) {
      if (!pricingReady) return;
      try {
        posthog.capture('paywall_action', { action_type: 'trial_started' });
      } catch {
        // A placeholder key must not take the screen down.
      }
      void finishPaywall();
      return;
    }
    if (current === 1 && !goalRef.current) return;
    if (current === 2 && !skillRef.current) return;
    if (current === 3 && !surfaceRef.current) return;
    goTo(current + 1);
  };

  const continueToPlans = () => {
    setTrialInterstitial(false);
    setTrialAccepted(true);
    moving.current = true;
    pageRef.current = 5;
    setPage(5);
    scroller.current?.scrollTo({ x: width * 5, animated: false });
    requestAnimationFrame(() => {
      moving.current = false;
    });
  };

  const cardWidth = Math.min(Math.max(width - theme.spacing.xl * 2, 0), 440);
  const tile = Math.floor((cardWidth - theme.spacing.xl * 2 - theme.spacing.md) / 2);

  return (
    <View
      style={[styles.screen, paywall && styles.screenDark]}
      onLayout={(event) => {
        const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
        setFrame((current) =>
          current.width === nextWidth && current.height === nextHeight ? current : { width: nextWidth, height: nextHeight },
        );
      }}
    >
      <View
        style={styles.pagerSlot}
        onLayout={(event) => {
          const nextHeight = event.nativeEvent.layout.height;
          setFrame((current) => (current.height === nextHeight ? current : { ...current, height: nextHeight }));
        }}
      >
        {width > 0 ? (
          <ScrollView
            ref={scroller}
            horizontal
            pagingEnabled
            bounces={false}
            decelerationRate="fast"
            disableIntervalMomentum
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onMomentumScrollEnd}
            scrollEventThrottle={16}
            testID="welcome-pager"
            style={styles.pager}
            contentContainerStyle={styles.pagerContent}
          >
            <View style={{ width, height: frame.height }}>
              <Image
                source={require('../../assets/onboarding-hero.png')}
                style={{ width: '100%', height: 400, backgroundColor: theme.colors.inkPrimary }}
                resizeMode="cover"
              />
              <View style={styles.copy}>
                <Text style={styles.heading}>Draw anything. No talent needed.</Text>
                <Text style={styles.subtitle}>Trace viral TikTok aesthetics directly onto real paper.</Text>
              </View>
            </View>

            <View style={[styles.surveyPage, { width, height: frame.height, paddingTop: insets.top + theme.spacing.md }]}>
              <View style={[styles.surveyCard, { width: cardWidth }]}>
                <Text style={styles.heading}>What is your main goal?</Text>
                <View style={styles.choiceList}>
                  {GOALS.map((item) => {
                    const selected = goal === item;
                    return (
                      <TouchableOpacity
                        key={item}
                        accessibilityRole="button"
                        accessibilityLabel={item}
                        accessibilityState={{ selected }}
                        activeOpacity={0.6}
                        onPress={() => chooseGoal(item)}
                        style={[styles.secondary, selected && styles.secondaryOn]}
                      >
                        <Text style={styles.secondaryText}>{item}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={[styles.surveyPage, { width, height: frame.height, paddingTop: insets.top + theme.spacing.md }]}>
              <View style={[styles.surveyCard, { width: cardWidth }]}>
                <Text style={styles.heading}>What's your skill level?</Text>
                <View style={styles.choiceList}>
                  {SKILLS.map((item) => {
                    const selected = skill === item;
                    return (
                      <TouchableOpacity
                        key={item}
                        accessibilityRole="button"
                        accessibilityLabel={item}
                        accessibilityState={{ selected }}
                        activeOpacity={0.6}
                        onPress={() => chooseSkill(item)}
                        style={[styles.secondary, selected && styles.secondaryOn]}
                      >
                        <Text style={styles.secondaryText}>{item}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={[styles.surveyPage, { width, height: frame.height, paddingTop: insets.top + theme.spacing.md }]}>
              <View style={[styles.surveyCard, { width: cardWidth }]}>
                <Text style={styles.heading}>What do you prefer to draw on?</Text>
                <View style={styles.surfaceGrid}>
                  {SURFACES.map((item) => {
                    const selected = surface === item;
                    return (
                      <TouchableOpacity
                        key={item}
                        accessibilityRole="button"
                        accessibilityLabel={item}
                        accessibilityState={{ selected }}
                        activeOpacity={0.6}
                        onPress={() => chooseSurface(item)}
                        style={[styles.surface, { width: tile, height: tile }, selected && styles.surfaceOn]}
                      >
                        <Text style={styles.surfaceText}>{item}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={[styles.step, styles.centerStep, { width, height: frame.height }]}>
              <SpinningRing />
              <Text style={styles.loaderText}>{loaderCopy}</Text>
            </View>

            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              style={[styles.stepDark, { width, height: frame.height }]}
              contentContainerStyle={styles.paywallScroll}
            >
              <Image accessibilityLabel="Hands holding a drawing" source={{ uri: PAYWALL_PHOTO }} resizeMode="cover" style={{ width, height: Math.round(windowHeight * 0.28) }} />
              <View style={styles.paywallBody}>
                {PLANS.map((item) => {
                  const selected = plan === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityLabel={item.name}
                      accessibilityState={{ selected }}
                      onPress={() => choosePlan(item.id)}
                      style={[styles.tier, selected ? styles.tierOn : styles.tierOff]}
                    >
                      <View style={styles.tierTop}>
                        <Text style={styles.tierName}>{item.name}</Text>
                        {item.badge ? (
                          <View style={styles.badge}>
                            <Text style={styles.badgeText}>{item.badge}</Text>
                          </View>
                        ) : null}
                      </View>
                      {item.id === 'annual' ? <TrialIncludedBadge /> : null}
                      <Text style={styles.tierPrice}>{prices[item.id]}</Text>
                      <Text style={styles.tierDetail}>{item.detail}</Text>
                      {item.id === 'annual' ? (
                        <TrialTimeline annualRenewalPrice={prices.annual} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.paywallSpacer} />
              <View style={styles.paywallActions}>
                {notice ? <Text style={styles.notice}>{notice}</Text> : null}
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={pillLabel}
                  accessibilityState={{ disabled: purchasing || !pricingReady }}
                  activeOpacity={0.7}
                  disabled={purchasing || !pricingReady}
                  hitSlop={theme.spacing.md}
                  onPress={onPrimary}
                  style={[styles.pill, (purchasing || !pricingReady) && styles.pillOff]}
                >
                  <Text style={styles.pillText}>{pillLabel}</Text>
                </TouchableOpacity>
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
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Skip and use my 1 free trace"
                  activeOpacity={0.7}
                  hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
                  onPress={() => {
                    try {
                      posthog.capture('paywall_action', { action_type: 'skipped_for_free_trace' });
                    } catch {
                      // A placeholder key must not take the screen down.
                    }
                    leaveToStudio();
                  }}
                  style={styles.skip}
                >
                  <Text style={styles.skipText}>Skip and use my 1 free trace</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </ScrollView>
        ) : null}
      </View>

      {paywall ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={leaveToStudio}
          style={[styles.close, { top: insets.top + theme.spacing.md, left: theme.spacing.lg }]}
        >
          <Text style={styles.closeMark}>×</Text>
        </Pressable>
      ) : null}

      {loader || paywall ? null : (
        <View
          style={[
            styles.continueWrap,
            { bottom: Math.max(theme.spacing.xl + theme.spacing.md, insets.bottom) },
          ]}
        >
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={pillLabel}
            accessibilityState={{ disabled: continueLocked || purchasing }}
            activeOpacity={0.7}
            disabled={continueLocked || purchasing}
            hitSlop={15}
            onPress={onPrimary}
            style={[styles.pill, (continueLocked || purchasing) && styles.pillOff]}
          >
            <Text style={styles.pillText}>{pillLabel}</Text>
          </TouchableOpacity>
        </View>
      )}
      <Modal
        visible={trialInterstitial}
        transparent
        animationType="fade"
        onRequestClose={leaveToStudio}
      >
        <View
          style={[
            styles.trialOverlay,
            {
              paddingTop: insets.top + theme.spacing.xl,
              paddingBottom: insets.bottom + theme.spacing.xl,
            },
          ]}
        >
          {trialInterstitial ? (
            <TrialInterstitialContent
              onContinue={continueToPlans}
              onSkip={leaveToStudio}
              annualRenewalPrice={pricingReady ? prices.annual : undefined}
            />
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  trialOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
    backgroundColor: theme.colors.hudDark,
  },
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  screenDark: {
    backgroundColor: theme.colors.inkPrimary,
  },
  pagerSlot: {
    flex: 1,
  },
  pager: {
    flex: 1,
  },
  pagerContent: {
    flexDirection: 'row',
  },
  copy: {
    flex: 1,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.xl,
  },
  step: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.xl,
  },
  surveyPage: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  surveyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    padding: theme.spacing.xl,
    gap: theme.spacing.xl,
    ...theme.shadows.studioCard,
  },
  close: {
    position: 'absolute',
    width: theme.spacing.xl + theme.spacing.md,
    height: theme.spacing.xl + theme.spacing.md,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
    ...theme.shadows.studioCard,
  },
  closeMark: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  skip: {
    marginTop: theme.spacing.sm,
    backgroundColor: theme.colors.transparent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.spacing.sm,
  },
  skipText: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  stepDark: {
    backgroundColor: theme.colors.inkPrimary,
  },
  centerStep: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    ...theme.typography.display,
    color: theme.colors.inkPrimary,
  },
  centerText: {
    textAlign: 'center',
    marginTop: theme.spacing.md,
  },
  subtitle: {
    marginTop: theme.spacing.sm,
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  choiceList: {
    marginTop: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
  secondary: {
    minHeight: theme.spacing.xl * 2 + theme.spacing.xs,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: theme.colors.transparent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.md,
  },
  secondaryOn: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },
  secondaryText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  surfaceGrid: {
    marginTop: theme.spacing.xl,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  surface: {
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: theme.colors.transparent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.sm,
  },
  surfaceOn: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },
  surfaceText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
    textAlign: 'center',
  },
  ring: {
    width: 130,
    height: 130,
    borderRadius: theme.radius.pill,
    borderWidth: 6,
    borderColor: theme.colors.accent,
    borderTopColor: theme.colors.transparent,
    backgroundColor: theme.colors.transparent,
  },
  loaderText: {
    marginTop: theme.spacing.xl,
    paddingHorizontal: theme.spacing.sm,
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
    textAlign: 'center',
  },
  paywallScroll: {
    flexGrow: 1,
    paddingBottom: theme.spacing.xl,
  },
  paywallBody: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    gap: theme.spacing.xl,
  },
  paywallSpacer: {
    flexGrow: 1,
    minHeight: theme.spacing.md,
  },
  paywallActions: {
    paddingHorizontal: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  legalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  legalText: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
    textDecorationLine: 'underline',
  },
  tier: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    ...theme.shadows.studioCard,
  },
  tierOn: {
    borderWidth: 1,
    borderColor: theme.colors.accent,
  },
  tierOff: {
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tierTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  tierName: {
    ...theme.typography.section,
    color: theme.colors.inkPrimary,
  },
  tierPrice: {
    ...theme.typography.display,
    color: theme.colors.inkPrimary,
  },
  tierDetail: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  badge: {
    backgroundColor: theme.colors.proGold,
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
  },
  badgeText: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
  },
  continueWrap: {
    position: 'absolute',
    left: theme.spacing.lg,
    right: theme.spacing.lg,
    zIndex: 3,
  },
  notice: {
    ...theme.typography.body,
    color: theme.colors.surface,
  },
  noticeDark: {
    color: theme.colors.inkPrimary,
  },
  pill: {
    minHeight: theme.spacing.xl * 2,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.studioCard,
  },
  pillOff: {
    opacity: 0.4,
  },
  pillText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
});
