import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { type RouletteSelection, type RouletteTheme } from '../data/roulettePrompts';

type Slot = 'style' | 'subject';
type Reel = Slot | 'both';

type PromptPick = {
  theme: RouletteTheme;
  value: string;
};

const REEL_ROW_HEIGHT = theme.spacing.xl * 3;
const REEL_STEP_DURATIONS = [45, 50, 60, 75, 95, 125, 165, 215, 275, 340] as const;

type Props = {
  activeThemes: readonly RouletteTheme[];
  onSelectionChange: (selection: RouletteSelection | null) => void;
  onRollingChange?: (rolling: boolean) => void;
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

function reelSequence(
  themes: readonly RouletteTheme[],
  slot: Slot,
  current: PromptPick | null,
  finalPick: PromptPick,
): PromptPick[] {
  const intermediateCount = REEL_STEP_DURATIONS.length - 1;
  const sequence = current ? [current] : [finalPick];
  for (let index = 0; index < intermediateCount; index += 1) {
    const next = randomPick(themes, slot, sequence[sequence.length - 1] ?? null);
    if (next) sequence.push(next);
  }
  sequence.push(finalPick);
  return sequence;
}

function runAnimation(animation: Animated.CompositeAnimation): Promise<boolean> {
  return new Promise((resolve) => {
    animation.start(({ finished }) => resolve(finished));
  });
}

export function IdeaRoulette({ activeThemes, onSelectionChange, onRollingChange }: Props) {
  const [stylePick, setStylePick] = useState<PromptPick | null>(() =>
    randomPick(activeThemes, 'style', null),
  );
  const [subjectPick, setSubjectPick] = useState<PromptPick | null>(() =>
    randomPick(activeThemes, 'subject', null),
  );
  const [rollingSlot, setRollingSlot] = useState<Reel | null>(null);
  const rollingRef = useRef(false);
  const mountedRef = useRef(true);
  const timeoutRefs = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stopReelRefs = useRef<Array<() => void>>([]);
  const activeAnimationsRef = useRef(new Set<Animated.CompositeAnimation>());
  const stylePickRef = useRef(stylePick);
  const subjectPickRef = useRef(subjectPick);
  const [styleReelItems, setStyleReelItems] = useState<PromptPick[]>(stylePick ? [stylePick] : []);
  const [subjectReelItems, setSubjectReelItems] = useState<PromptPick[]>(subjectPick ? [subjectPick] : []);
  const styleOffset = useRef(new Animated.Value(0)).current;
  const subjectOffset = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    stylePickRef.current = stylePick;
    subjectPickRef.current = subjectPick;
  }, [stylePick, subjectPick]);

  useEffect(() => {
    const isActive = (pick: PromptPick | null) =>
      pick && activeThemes.some((promptTheme) => promptTheme.id === pick.theme.id);
    if (!isActive(stylePickRef.current)) {
      const next = randomPick(activeThemes, 'style', stylePickRef.current);
      stylePickRef.current = next;
      setStylePick(next);
      setStyleReelItems(next ? [next] : []);
      styleOffset.setValue(0);
    }
    if (!isActive(subjectPickRef.current)) {
      const next = randomPick(activeThemes, 'subject', subjectPickRef.current);
      subjectPickRef.current = next;
      setSubjectPick(next);
      setSubjectReelItems(next ? [next] : []);
      subjectOffset.setValue(0);
    }
  }, [activeThemes, styleOffset, subjectOffset]);

  useEffect(() => {
    onSelectionChange(
      stylePick && subjectPick ? { style: stylePick.value, subject: subjectPick.value } : null,
    );
  }, [onSelectionChange, stylePick, subjectPick]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      timeoutRefs.current.forEach(clearTimeout);
      stopReelRefs.current = [];
      activeAnimationsRef.current.forEach((animation) => animation.stop());
      activeAnimationsRef.current.clear();
      styleOffset.stopAnimation();
      subjectOffset.stopAnimation();
    };
  }, [styleOffset, subjectOffset]);

  const roll = useCallback(
    (reel: Reel) => {
      if (rollingRef.current || activeThemes.length === 0) return;

      const finalStyle =
        reel === 'subject'
          ? stylePickRef.current
          : randomPick(activeThemes, 'style', stylePickRef.current);
      const finalSubject =
        reel === 'style'
          ? subjectPickRef.current
          : randomPick(activeThemes, 'subject', subjectPickRef.current);
      if ((reel !== 'subject' && !finalStyle) || (reel !== 'style' && !finalSubject)) return;

      rollingRef.current = true;
      setRollingSlot(reel);
      onRollingChange?.(true);
      let reelsRunning = (reel === 'both' ? 2 : 1);
      const schedule = (callback: () => void, delay: number) => {
        const timeout = setTimeout(() => {
          timeoutRefs.current = timeoutRefs.current.filter((item) => item !== timeout);
          callback();
        }, delay);
        timeoutRefs.current.push(timeout);
        return timeout;
      };
      const finishReel = () => {
        reelsRunning -= 1;
        if (reelsRunning === 0 && mountedRef.current) {
          rollingRef.current = false;
          stopReelRefs.current = [];
          setRollingSlot(null);
          onRollingChange?.(false);
        }
      };

      const runReel = (
        slot: Slot,
        finalPick: PromptPick,
        sequence: PromptPick[],
        offset: Animated.Value,
        setItems: (items: PromptPick[]) => void,
        startDelay: number,
      ) => {
        let stopRequested = false;
        let currentIndex = 0;
        let landedPick = finalPick;
        const stopReel = () => {
          stopRequested = true;
        };
        stopReelRefs.current.push(stopReel);
        setItems(sequence);
        offset.setValue(0);

        void (async () => {
          if (startDelay > 0) {
            await new Promise<void>((resolve) => {
              schedule(resolve, startDelay);
            });
          } else {
            await new Promise<void>((resolve) => {
              schedule(resolve, 0);
            });
          }

          if (!mountedRef.current) return;
          for (let index = 1; index < sequence.length; index += 1) {
            if (stopRequested) break;
            const animation = Animated.timing(offset, {
              toValue: -REEL_ROW_HEIGHT * index,
              duration:
                REEL_STEP_DURATIONS[Math.min(index - 1, REEL_STEP_DURATIONS.length - 1)],
              easing: Easing.linear,
              useNativeDriver: true,
            });
            activeAnimationsRef.current.add(animation);
            const finished = await runAnimation(animation);
            activeAnimationsRef.current.delete(animation);
            if (!finished) {
              if (mountedRef.current) {
                stopReelRefs.current = stopReelRefs.current.filter((item) => item !== stopReel);
                finishReel();
              }
              return;
            }
            if (!mountedRef.current) return;
            currentIndex = index;
            if (stopRequested) break;
            if (Platform.OS !== 'web') {
              void Haptics.selectionAsync().catch(() => undefined);
            }
          }

          if (!mountedRef.current) return;
          if (stopRequested) {
            landedPick = sequence[currentIndex] ?? finalPick;
          } else {
            currentIndex = sequence.length - 1;
          }
          const targetOffset = -REEL_ROW_HEIGHT * currentIndex;
          const overshoot = Animated.timing(offset, {
            toValue: targetOffset - theme.spacing.xs,
            duration: theme.spacing.xl * 3,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          });
          activeAnimationsRef.current.add(overshoot);
          const overshootFinished = await runAnimation(overshoot);
          activeAnimationsRef.current.delete(overshoot);
          if (!overshootFinished) {
            if (mountedRef.current) {
              stopReelRefs.current = stopReelRefs.current.filter((item) => item !== stopReel);
              finishReel();
            }
            return;
          }
          if (!mountedRef.current) return;

          const settle = Animated.spring(offset, {
            toValue: targetOffset,
            tension: 180,
            friction: 9,
            useNativeDriver: true,
          });
          activeAnimationsRef.current.add(settle);
          const settleFinished = await runAnimation(settle);
          activeAnimationsRef.current.delete(settle);
          if (!settleFinished) {
            if (mountedRef.current) {
              stopReelRefs.current = stopReelRefs.current.filter((item) => item !== stopReel);
              finishReel();
            }
            return;
          }
          if (!mountedRef.current) return;

          if (slot === 'style') {
            stylePickRef.current = landedPick;
            setStylePick(landedPick);
          } else {
            subjectPickRef.current = landedPick;
            setSubjectPick(landedPick);
          }
          if (Platform.OS !== 'web') {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          }
          stopReelRefs.current = stopReelRefs.current.filter((item) => item !== stopReel);
          finishReel();
        })();
      };

      if (reel !== 'subject' && finalStyle) {
        runReel(
          'style',
          finalStyle,
          reelSequence(activeThemes, 'style', stylePickRef.current, finalStyle),
          styleOffset,
          setStyleReelItems,
          0,
        );
      }
      if (reel !== 'style' && finalSubject) {
        runReel(
          'subject',
          finalSubject,
          reelSequence(activeThemes, 'subject', subjectPickRef.current, finalSubject),
          subjectOffset,
          setSubjectReelItems,
          reel === 'both' ? theme.spacing.xl * 5 : 0,
        );
      }
    },
    [activeThemes, onRollingChange, styleOffset, subjectOffset],
  );

  const stopRolling = useCallback(() => {
    stopReelRefs.current.forEach((stopReel) => stopReel());
  }, []);

  const styleTint = stylePick?.theme.headerTint ?? theme.colors.surfaceMuted;
  const subjectTint = subjectPick?.theme.headerTint ?? theme.colors.surfaceMuted;
  const hasThemes = activeThemes.length > 0;

  return (
    <View style={styles.container}>
      <SlotCard
        label="STYLE / VIBE"
        pick={stylePick}
        reelItems={styleReelItems}
        offset={styleOffset}
        tint={styleTint}
        disabled={!hasThemes || rollingSlot !== null}
        onPress={() => roll('style')}
      />
      <SlotCard
        label="SUBJECT"
        pick={subjectPick}
        reelItems={subjectReelItems}
        offset={subjectOffset}
        tint={subjectTint}
        disabled={!hasThemes || rollingSlot !== null}
        onPress={() => roll('subject')}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={rollingSlot ? 'Stop rolling prompts' : 'Roll Prompt'}
        accessibilityHint="Spins both prompt slots"
        disabled={!hasThemes}
        onPress={rollingSlot ? stopRolling : () => roll('both')}
        style={({ pressed }) => [styles.rollButton, pressed && styles.rollButtonPressed]}
      >
        <Ionicons
          name={rollingSlot ? 'stop-circle-outline' : 'play-circle-outline'}
          size={theme.typography.body.fontSize}
          color={theme.colors.surface}
        />
        <Text style={styles.rollText}>{rollingSlot ? 'Stop' : 'Roll Prompt'}</Text>
      </Pressable>
    </View>
  );
}

function SlotCard({
  label,
  pick,
  reelItems,
  offset,
  tint,
  disabled,
  onPress,
}: {
  label: string;
  pick: PromptPick | null;
  reelItems: PromptPick[];
  offset: Animated.Value;
  tint: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${pick?.value ?? 'no theme selected'}. Tap to re-roll.`}
      accessibilityHint={`Re-rolls only the ${label.toLowerCase()} slot`}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardHeader}>
        <View style={[styles.themeRail, { backgroundColor: tint }]} />
        <View style={styles.headerCopy}>
          <Text style={styles.headerLabel}>{label}</Text>
          <Text style={styles.themeLabel}>{pick?.theme.name ?? 'Choose a theme'}</Text>
        </View>
        <View style={styles.rerollHint}>
          <Ionicons
            name="refresh-outline"
            size={theme.typography.caption.fontSize}
            color={theme.colors.inkSecondary}
          />
          <Text style={styles.hintText}>Re-roll</Text>
        </View>
      </View>
      <View style={styles.cardBody}>
        <View style={styles.reelWindow}>
          <Animated.View style={[styles.reelStrip, { transform: [{ translateY: offset }] }]}>
            {reelItems.map((item, index) => (
              <Text
                key={`${item.theme.id}-${item.value}-${index}`}
                accessibilityLiveRegion={index === reelItems.length - 1 ? 'polite' : undefined}
                numberOfLines={2}
                style={styles.promptText}
              >
                {item.value}
              </Text>
            ))}
            {reelItems.length === 0 ? (
              <Text numberOfLines={2} style={styles.promptText}>
                {pick?.value ?? 'Choose a theme'}
              </Text>
            ) : null}
          </Animated.View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: theme.spacing.sm,
  },
  card: {
    minHeight: theme.spacing.xl * 6 - theme.spacing.md,
    overflow: 'hidden',
    borderWidth: theme.spacing.xs / 4,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
  },
  cardPressed: {
    borderColor: theme.colors.inkSecondary,
  },
  cardHeader: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    borderBottomWidth: theme.spacing.xs / 4,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  themeRail: {
    width: theme.spacing.xs,
    alignSelf: 'stretch',
    borderRadius: theme.radius.pill,
  },
  headerCopy: {
    flex: 1,
    gap: theme.spacing.xs,
  },
  headerLabel: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
  },
  themeLabel: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
    textTransform: 'none',
  },
  rerollHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  hintText: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
  },
  cardBody: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md - theme.spacing.xs,
  },
  reelWindow: {
    height: REEL_ROW_HEIGHT,
    overflow: 'hidden',
  },
  reelStrip: {
    alignItems: 'stretch',
  },
  promptText: {
    height: REEL_ROW_HEIGHT,
    textAlignVertical: 'center',
    ...theme.typography.roulettePrompt,
    color: theme.colors.inkPrimary,
  },
  rollButton: {
    width: '100%',
    height: theme.spacing.xl * 2 + theme.spacing.xs / 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.inkPrimary,
  },
  rollButtonPressed: {
    backgroundColor: theme.colors.inkSecondary,
    transform: [{ scale: 0.99 }],
  },
  rollText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
  },
});
