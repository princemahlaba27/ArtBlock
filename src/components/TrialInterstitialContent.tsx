import { Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';

type Props = {
  onContinue: () => void;
  onSkip?: () => void;
  annualRenewalPrice?: string;
};

export function TrialInterstitialContent({ onContinue, onSkip, annualRenewalPrice }: Props) {
  return (
    <View style={styles.card}>
      <TrialIncludedBadge />
      <Text style={styles.info}>
        The annual offer includes a 3-day trial for eligible accounts. The plan price and terms are
        shown before you confirm. Weekly is billed immediately and has no trial.
      </Text>
      <TrialTimeline annualRenewalPrice={annualRenewalPrice} />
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

export function TrialIncludedBadge() {
  return (
    <View style={styles.trialBadge} accessibilityRole="text">
      <Text style={styles.checkmark}>✓</Text>
      <Text style={styles.badgeText}>3-Day Free Trial Included</Text>
    </View>
  );
}

export function TrialTimeline({ annualRenewalPrice }: { annualRenewalPrice?: string }) {
  const renewalPrice = annualRenewalPrice ?? 'the annual price shown before confirmation';
  return (
    <View style={styles.timeline}>
      <TimelineStep number="1" title="Today" detail="Free access" />
      <TimelineStep
        number="2"
        title="Before trial ends"
        detail="Cancel anytime in Settings"
      />
      <TimelineStep
        number="3"
        title="After 3 days"
        detail="Auto-renews at"
        price={renewalPrice}
      />
    </View>
  );
}

function TimelineStep({
  number,
  title,
  detail,
  price,
}: {
  number: string;
  title: string;
  detail: string;
  price?: string;
}) {
  return (
    <View style={styles.timelineRow}>
      <View style={styles.stepMarker}>
        <Text style={styles.stepNumber}>{number}</Text>
      </View>
      <View style={styles.stepCopy}>
        <Text style={styles.stepTitle}>{title}</Text>
        <Text style={styles.stepDetail}>{detail}</Text>
        {price ? <Text style={styles.stepPrice}>{price}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 420,
    padding: theme.spacing.xl,
    gap: theme.spacing.lg,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  trialBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.accentSoft,
  },
  checkmark: {
    ...theme.typography.bodyStrong,
    color: theme.colors.success,
  },
  badgeText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  info: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  timeline: {
    gap: theme.spacing.md,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
  },
  stepMarker: {
    width: theme.spacing.xl,
    height: theme.spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceMuted,
  },
  stepNumber: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
  },
  stepCopy: {
    flex: 1,
    gap: theme.spacing.xs,
  },
  stepTitle: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  stepDetail: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  stepPrice: {
    ...theme.typography.section,
    color: theme.colors.inkPrimary,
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
