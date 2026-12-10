import Ionicons from '@expo/vector-icons/Ionicons';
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
      <Text style={styles.heading}>Your trial, clearly explained</Text>
      <Text style={styles.info}>
        Eligible annual plans include a 3-day trial. Review the renewal price before subscribing;
        weekly plans are billed immediately and have no trial.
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
      <Ionicons
        name="checkmark-circle"
        size={theme.typography.body.fontSize}
        color={theme.colors.accent}
      />
      <Text style={styles.badgeText}>3-Day Free Trial Included</Text>
    </View>
  );
}

export function TrialTimeline({ annualRenewalPrice }: { annualRenewalPrice?: string }) {
  const renewalPrice = annualRenewalPrice ?? '$29.99/yr';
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
        {price ? (
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.stepPrice}>
            {price}
          </Text>
        ) : null}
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
    ...theme.shadows.studioCard,
  },
  trialBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
  },
  badgeText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  info: {
    ...theme.typography.body,
    lineHeight: theme.spacing.lg + theme.spacing.xs / 2,
    color: theme.colors.inkSecondary,
  },
  heading: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  timeline: {
    padding: theme.spacing.md,
    gap: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surface,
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
    borderWidth: 1,
    borderColor: theme.colors.border,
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
    ...theme.typography.title,
    color: theme.colors.accent,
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
    color: theme.colors.surface,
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
