import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useState } from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PRIVACY_URL, TERMS_URL } from '../constants/Legal';
import { theme } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';
import { isPreviewDevice } from '../runtime/previewDevice';
import { grantPremium, isPremium } from '../storage/preferences';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;
type IonName = keyof typeof Ionicons.glyphMap;

const ACCOUNT_ROWS: { icon: IonName; label: string; action: 'restore' | 'rate' }[] = [
  { icon: 'refresh', label: 'Restore Purchases', action: 'restore' },
  { icon: 'star', label: 'Rate on App Store', action: 'rate' },
];

const HELP_ROWS: { icon: IonName; label: string; action: 'feature' }[] = [
  { icon: 'bulb', label: 'Request a Feature', action: 'feature' },
];

const LEGAL_ROWS: { icon: IonName; label: string; action: 'privacy' | 'terms' }[] = [
  { icon: 'lock-closed', label: 'Privacy Policy', action: 'privacy' },
  { icon: 'document-text', label: 'Terms of Use', action: 'terms' },
];

const FEATURE_EMAIL = 'princemahlaba27@gmail.com';
const FEATURE_MAIL = `mailto:${FEATURE_EMAIL}?subject=${encodeURIComponent('ArtBlock Feature Request')}&body=${encodeURIComponent('Hi Khotso,\n\nI have a feature request for ArtBlock.\n')}`;

/** Empty until ArtBlock has a real App Store id. Never fill this with a placeholder number. */
const APP_STORE_ID = '';

export function SettingsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [premium, setPremium] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        try {
          const localPremium = await isPremium();
          if (Platform.OS === 'web' || isPreviewDevice()) {
            if (active) setPremium(localPremium);
            return;
          }
          const purchases = await import('react-native-purchases');
          if (!purchases.default.isConfigured()) {
            if (active) setPremium(localPremium);
            return;
          }
          const customerInfo = await purchases.default.getCustomerInfo();
          if (active) setPremium(Boolean(customerInfo.entitlements.active.pro));
        } catch (cause: unknown) {
          console.warn('Subscription status could not be refreshed.', cause);
          if (active) {
            setPremium(false);
            setNotice('Subscription status could not be refreshed.');
          }
        }
      })();
      return () => {
        active = false;
      };
    }, []),
  );

  const goBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigation.navigate('Studio');
  };

  const openUpgrade = () => {
    navigation.navigate('TrialInterstitial', {
      title: 'ArtBlock Pro',
      prompts: [],
      mode: 'single',
    });
  };

  const openManageSubscription = () => {
    void Linking.openURL('https://apps.apple.com/account/subscriptions').catch(() => setNotice('That page could not open.'));
  };

  const restorePurchases = async () => {
    setNotice(null);
    if (Platform.OS === 'web') {
      setNotice('Restore runs on your phone.');
      return;
    }
    try {
      const purchases = await import('react-native-purchases');
      const info = await purchases.default.restorePurchases();
      if (Object.keys(info.entitlements.active).length > 0) {
        await grantPremium();
        setPremium(true);
      }
    } catch {
      setNotice('Restore did not finish.');
    }
  };

  const rateApp = async () => {
    setNotice(null);
    try {
      const storeReview = await import('expo-store-review');
      if (await storeReview.isAvailableAsync()) {
        await storeReview.requestReview();
        return;
      }
    } catch {
      // The native prompt is unavailable, so the alert below is the fallback.
    }
    if (!APP_STORE_ID) {
      Alert.alert('Rate on App Store', 'ArtBlock does not have an App Store id yet.');
      return;
    }
    const url = `https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Rate on App Store', APP_STORE_ID);
    }
  };

  const requestFeature = async () => {
    setNotice(null);
    try {
      const canOpen = await Linking.canOpenURL(FEATURE_MAIL);
      if (!canOpen) {
        Alert.alert('Mail could not open', FEATURE_EMAIL);
        return;
      }
      await Linking.openURL(FEATURE_MAIL);
    } catch {
      Alert.alert('Mail could not open', FEATURE_EMAIL);
    }
  };

  const onRow = (action: string) => {
    if (action === 'restore') {
      void restorePurchases();
      return;
    }
    if (action === 'rate') {
      void rateApp();
      return;
    }
    if (action === 'feature') {
      void requestFeature();
      return;
    }
    if (action === 'privacy') {
      void Linking.openURL(PRIVACY_URL).catch(() => setNotice('That page could not open.'));
      return;
    }
    void Linking.openURL(TERMS_URL).catch(() => setNotice('That page could not open.'));
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + theme.spacing.md }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} style={styles.back}>
          <Ionicons name="chevron-back" size={theme.typography.section.fontSize} color={theme.colors.inkPrimary} />
        </TouchableOpacity>
        {premium !== null ? (
          <View style={styles.hero}>
            <View style={styles.heroCopy}>
              <Text style={styles.heroEyebrow}>{premium ? 'YOUR MEMBERSHIP' : 'ARTBLOCK PRO'}</Text>
              <Text style={styles.heroTitle}>{premium ? 'You’re all set' : 'Make room to draw'}</Text>
              <Text style={styles.heroSubtitle}>
                {premium
                  ? 'Your Pro tools are ready whenever inspiration strikes.'
                  : 'All prompt packs, photo references, and unlimited tracing.'}
              </Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={premium ? 'Manage Subscription' : 'Upgrade Now'}
              activeOpacity={0.7}
              onPress={premium ? openManageSubscription : openUpgrade}
              style={styles.upgrade}
            >
              <Text style={styles.upgradeText}>{premium ? 'Manage Subscription' : 'Upgrade to Pro'}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, theme.spacing.xl) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.group}>
          <Text style={styles.groupLabel}>Account</Text>
          <View style={styles.card}>
            {ACCOUNT_ROWS.map((row, index) => (
              <SettingsRow
                key={row.label}
                icon={row.icon}
                label={row.label}
                last={index === ACCOUNT_ROWS.length - 1}
                onPress={() => onRow(row.action)}
              />
            ))}
          </View>
        </View>

        <View style={styles.group}>
          <Text style={styles.groupLabel}>Help & feedback</Text>
          <View style={styles.card}>
            {HELP_ROWS.map((row, index) => (
              <SettingsRow
                key={row.label}
                icon={row.icon}
                label={row.label}
                last={index === HELP_ROWS.length - 1}
                onPress={() => onRow(row.action)}
              />
            ))}
          </View>
        </View>

        <View style={styles.group}>
          <Text style={styles.groupLabel}>Legal</Text>
          <View style={styles.card}>
            {LEGAL_ROWS.map((row, index) => (
              <SettingsRow
                key={row.label}
                icon={row.icon}
                label={row.label}
                last={index === LEGAL_ROWS.length - 1}
                onPress={() => onRow(row.action)}
              />
            ))}
          </View>
        </View>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      </ScrollView>
    </View>
  );
}

function SettingsRow({
  icon,
  label,
  last,
  onPress,
}: {
  icon: IonName;
  label: string;
  last: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      activeOpacity={0.6}
      onPress={onPress}
      style={[styles.row, !last && styles.rowRule]}
    >
      <Ionicons name={icon} size={theme.typography.section.fontSize} color={theme.colors.inkPrimary} />
      <Text style={styles.rowLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={theme.typography.body.fontSize} color={theme.colors.inkSecondary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  top: {
    paddingHorizontal: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingTop: theme.spacing.xl,
    paddingHorizontal: theme.spacing.lg,
    gap: theme.spacing.lg,
  },
  back: {
    width: theme.spacing.xl + theme.spacing.md,
    height: theme.spacing.xl + theme.spacing.md,
    borderRadius: theme.radius.button,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    ...theme.shadows.studioCard,
  },
  hero: {
    borderWidth: 1,
    borderColor: theme.colors.inkPrimary,
    backgroundColor: theme.colors.inkPrimary,
    borderRadius: theme.radius.card,
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  heroCopy: {
    gap: theme.spacing.xs,
  },
  heroEyebrow: {
    ...theme.typography.caption,
    alignSelf: 'flex-start',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs / 2,
    borderRadius: theme.spacing.xs,
    backgroundColor: theme.colors.accent,
    color: theme.colors.surface,
  },
  heroTitle: {
    ...theme.typography.title,
    color: theme.colors.surface,
  },
  heroSubtitle: {
    ...theme.typography.body,
    color: theme.colors.surfaceMuted,
  },
  upgrade: {
    width: '100%',
    height: theme.spacing.xl * 2 + theme.spacing.xs / 2,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  upgradeText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
  },
  card: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    overflow: 'hidden',
  },
  group: {
    gap: theme.spacing.sm,
  },
  groupLabel: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
    paddingHorizontal: theme.spacing.xs,
  },
  row: {
    minHeight: theme.spacing.xl * 2,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  rowRule: {
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  rowLabel: {
    flex: 1,
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  notice: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
});
