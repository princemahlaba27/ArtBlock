import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';

type Props = {
  onContinue: () => void;
  onSkip?: () => void;
};

export function TrialInterstitialContent({ onContinue, onSkip }: Props) {
  const enabled = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(enabled, {
      toValue: 1,
      duration: 500,
      useNativeDriver: false,
    }).start();
  }, [enabled]);

  const trackColor = enabled.interpolate({
    inputRange: [0, 1],
    outputRange: [theme.colors.border, theme.colors.accent],
  });
  const thumbPosition = enabled.interpolate({
    inputRange: [0, 1],
    outputRange: [theme.spacing.xs, theme.spacing.xl],
  });

  return (
    <View style={styles.card}>
      <View style={styles.statusRow}>
        <Animated.View style={[styles.toggle, { backgroundColor: trackColor }]}>
          <Animated.View style={[styles.thumb, { transform: [{ translateX: thumbPosition }] }]} />
        </Animated.View>
        <Text style={styles.status}>3 days free trial is enabled!</Text>
      </View>
      <Text style={styles.info}>
        The annual plan may include a 3-day trial for eligible accounts. You’ll see the offer and renewal
        price before confirming. The weekly plan has no free trial.
      </Text>
      <Pressable accessibilityRole="button" onPress={onContinue} style={styles.primary}>
        <Text style={styles.primaryText}>Continue to plans</Text>
      </Pressable>
      {onSkip ? (
        <Pressable accessibilityRole="button" onPress={onSkip} style={styles.skip}>
          <Text style={styles.skipText}>Not now</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 420,
    padding: theme.spacing.xl,
    gap: theme.spacing.xl,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  toggle: {
    width: theme.spacing.xl * 2,
    height: theme.spacing.xl + theme.spacing.xs,
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
  },
  thumb: {
    width: theme.spacing.lg,
    height: theme.spacing.lg,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
  },
  status: {
    flex: 1,
    ...theme.typography.section,
    color: theme.colors.inkPrimary,
  },
  info: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  primary: {
    minHeight: theme.spacing.xl * 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
  },
  primaryText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  skip: {
    alignItems: 'center',
    paddingVertical: theme.spacing.xs,
  },
  skipText: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
});
