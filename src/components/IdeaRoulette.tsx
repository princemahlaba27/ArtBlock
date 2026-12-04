import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { type RouletteSelection, type RouletteTheme } from '../data/roulettePrompts';
import { theme } from '../constants/theme';

type Slot = 'style' | 'subject';

type PromptPick = {
  theme: RouletteTheme;
  value: string;
};

type Props = {
  activeThemes: readonly RouletteTheme[];
  onSelectionChange: (selection: RouletteSelection | null) => void;
};

function randomPick(
  themes: readonly RouletteTheme[],
  slot: Slot,
  current: PromptPick | null,
): PromptPick | null {
  const candidates = themes.flatMap((promptTheme) =>
    promptTheme[slot === 'style' ? 'styles' : 'subjects'].map((value) => ({
      theme: promptTheme,
      value,
    })),
  );
  if (candidates.length === 0) return null;
  const alternatives = candidates.filter(
    (candidate) =>
      candidate.value !== current?.value || candidate.theme.id !== current.theme.id,
  );
  const choices = alternatives.length > 0 ? alternatives : candidates;
  return choices[Math.floor(Math.random() * choices.length)] ?? null;
}

function animatedContentStyle(progress: Animated.Value) {
  return {
    opacity: progress.interpolate({
      inputRange: [0, 0.25, 0.75, 1],
      outputRange: [0.35, 1, 0.55, 1],
    }),
    transform: [
      {
        translateY: progress.interpolate({
          inputRange: [0, 0.25, 0.75, 1],
          outputRange: [12, -3, 5, 0],
        }),
      },
    ],
  };
}

export function IdeaRoulette({ activeThemes, onSelectionChange }: Props) {
  const [stylePick, setStylePick] = useState<PromptPick | null>(() =>
    randomPick(activeThemes, 'style', null),
  );
  const [subjectPick, setSubjectPick] = useState<PromptPick | null>(() =>
    randomPick(activeThemes, 'subject', null),
  );
  const [rollingSlot, setRollingSlot] = useState<Slot | 'both' | null>(null);
  const rollingRef = useRef(false);
  const mountedRef = useRef(true);
  const tickerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const styleProgress = useRef(new Animated.Value(1)).current;
  const subjectProgress = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    setStylePick((current) =>
      current && activeThemes.some((promptTheme) => promptTheme.id === current.theme.id)
        ? current
        : randomPick(activeThemes, 'style', current),
    );
    setSubjectPick((current) =>
      current && activeThemes.some((promptTheme) => promptTheme.id === current.theme.id)
        ? current
        : randomPick(activeThemes, 'subject', current),
    );
  }, [activeThemes]);

  useEffect(() => {
    onSelectionChange(
      stylePick && subjectPick
        ? { style: stylePick.value, subject: subjectPick.value }
        : null,
    );
  }, [onSelectionChange, stylePick, subjectPick]);

  useEffect(
    () => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        if (tickerRef.current) clearInterval(tickerRef.current);
        styleProgress.stopAnimation();
        subjectProgress.stopAnimation();
      };
    },
    [styleProgress, subjectProgress],
  );

  const roll = useCallback(
    (slot: Slot | 'both') => {
      if (rollingRef.current || activeThemes.length === 0) return;

      const nextStyle = slot === 'subject' ? stylePick : randomPick(activeThemes, 'style', stylePick);
      const nextSubject =
        slot === 'style' ? subjectPick : randomPick(activeThemes, 'subject', subjectPick);
      if ((slot === 'style' && !nextStyle) || (slot === 'subject' && !nextSubject)) return;
      if (slot === 'both' && (!nextStyle || !nextSubject)) return;

      rollingRef.current = true;
      setRollingSlot(slot);
      void Haptics.selectionAsync().catch(() => undefined);

      const animateStyle = slot !== 'subject';
      const animateSubject = slot !== 'style';
      if (animateStyle) styleProgress.setValue(0);
      if (animateSubject) subjectProgress.setValue(0);

      const tickerSlot = () => {
        if (animateStyle) {
          setStylePick((current) => randomPick(activeThemes, 'style', current));
        }
        if (animateSubject) {
          setSubjectPick((current) => randomPick(activeThemes, 'subject', current));
        }
      };
      tickerSlot();
      tickerRef.current = setInterval(tickerSlot, 75);

      const animations: Animated.CompositeAnimation[] = [];
      if (animateStyle) {
        animations.push(
          Animated.timing(styleProgress, {
            toValue: 1,
            duration: 500,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        );
      }
      if (animateSubject) {
        animations.push(
          Animated.timing(subjectProgress, {
            toValue: 1,
            duration: 500,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        );
      }

      Animated.parallel(animations).start(({ finished }) => {
        if (tickerRef.current) clearInterval(tickerRef.current);
        tickerRef.current = null;
        rollingRef.current = false;
        if (!finished) {
          if (mountedRef.current) setRollingSlot(null);
          return;
        }
        if (animateStyle) setStylePick(nextStyle);
        if (animateSubject) setSubjectPick(nextSubject);
        setRollingSlot(null);
      });
    },
    [activeThemes, stylePick, subjectPick, styleProgress, subjectProgress],
  );

  const styleTint = stylePick?.theme.headerTint ?? theme.colors.surfaceMuted;
  const subjectTint = subjectPick?.theme.headerTint ?? theme.colors.surfaceMuted;
  const hasThemes = activeThemes.length > 0;

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Style or vibe: ${stylePick?.value ?? 'no theme selected'}. Tap to re-roll.`}
        accessibilityHint="Re-rolls only the style slot"
        disabled={!hasThemes || rollingSlot !== null}
        onPress={() => roll('style')}
        style={styles.card}
      >
        <View style={[styles.cardHeader, { backgroundColor: styleTint }]}>
          <Text style={[styles.headerLabel, { color: stylePick?.theme.headerTextColor ?? theme.colors.inkPrimary }]}>
            STYLE / VIBE
          </Text>
          <View style={styles.rerollHint}>
            <Text
              style={[
                styles.hintText,
                { color: stylePick?.theme.headerTextColor ?? theme.colors.inkPrimary },
              ]}
            >
              Tap to re-roll
            </Text>
            <Ionicons
              name="refresh-outline"
              size={theme.typography.body.fontSize}
              color={stylePick?.theme.headerTextColor ?? theme.colors.inkPrimary}
            />
          </View>
        </View>
        <Animated.View style={[styles.cardBody, animatedContentStyle(styleProgress)]}>
          <Text numberOfLines={2} style={styles.promptText}>
            {stylePick?.value ?? 'Select a theme'}
          </Text>
        </Animated.View>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Subject: ${subjectPick?.value ?? 'no theme selected'}. Tap to re-roll.`}
        accessibilityHint="Re-rolls only the subject slot"
        disabled={!hasThemes || rollingSlot !== null}
        onPress={() => roll('subject')}
        style={styles.card}
      >
        <View style={[styles.cardHeader, { backgroundColor: subjectTint }]}>
          <Text style={[styles.headerLabel, { color: subjectPick?.theme.headerTextColor ?? theme.colors.inkPrimary }]}>
            SUBJECT
          </Text>
          <View style={styles.rerollHint}>
            <Text
              style={[
                styles.hintText,
                { color: subjectPick?.theme.headerTextColor ?? theme.colors.inkPrimary },
              ]}
            >
              Tap to re-roll
            </Text>
            <Ionicons
              name="refresh-outline"
              size={theme.typography.body.fontSize}
              color={subjectPick?.theme.headerTextColor ?? theme.colors.inkPrimary}
            />
          </View>
        </View>
        <Animated.View style={[styles.cardBody, animatedContentStyle(subjectProgress)]}>
          <Text numberOfLines={2} style={styles.promptText}>
            {subjectPick?.value ?? 'Select a theme'}
          </Text>
        </Animated.View>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Roll Again"
        disabled={!hasThemes || rollingSlot !== null}
        onPress={() => roll('both')}
        style={({ pressed }) => [styles.rollButton, pressed && styles.rollButtonPressed]}
      >
        <Ionicons name="refresh-outline" size={theme.typography.body.fontSize} color={theme.colors.inkSecondary} />
        <Text style={styles.rollText}>{rollingSlot === 'both' ? 'Rolling…' : 'Roll Again'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: theme.spacing.xl,
  },
  card: {
    minHeight: 140,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
    overflow: 'hidden',
    ...theme.shadows.studioCard,
  },
  cardHeader: {
    minHeight: 40,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLabel: {
    ...theme.typography.caption,
  },
  rerollHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  hintText: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
  },
  cardBody: {
    flex: 1,
    minHeight: 98,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.md,
  },
  promptText: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  rollButton: {
    minHeight: 44,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    gap: theme.spacing.sm,
    borderRadius: theme.radius.pill,
  },
  rollButtonPressed: {
    backgroundColor: theme.colors.surfaceMuted,
  },
  rollText: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
});
