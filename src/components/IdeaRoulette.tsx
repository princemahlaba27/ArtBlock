import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import {
  rouletteIdeas,
  type RouletteIdea,
  type RouletteTheme,
} from '../data/roulettePrompts';

type Slot = 'style' | 'subject';
type ReelItems = RouletteIdea[];

const REEL_ROW_HEIGHT = theme.spacing.xl * 3 + theme.spacing.xs;
const REEL_ITEM_COUNT = 24;
const STYLE_SPIN_DURATION = theme.spacing.xl * 60 + theme.spacing.xl * 2;
const SUBJECT_SPIN_DURATION = STYLE_SPIN_DURATION + theme.spacing.xl * 25;
const FALLBACK_IDEAS = rouletteIdeas.filter((idea) => !idea.theme.isPro);

type Props = {
  activeThemes: readonly RouletteTheme[];
  preferredThemeId?: RouletteTheme['id'] | null;
  onSelectionChange: (selection: RouletteIdea | null) => void;
  onRollingChange?: (rolling: boolean) => void;
};

function randomPick(ideas: readonly RouletteIdea[], currentId?: string): RouletteIdea | null {
  if (ideas.length === 0) return null;
  const alternatives = ideas.filter((idea) => idea.id !== currentId);
  const choices = alternatives.length > 0 ? alternatives : ideas;
  return choices[Math.floor(Math.random() * choices.length)] ?? null;
}

function makeSequence(ideas: readonly RouletteIdea[], finalPick: RouletteIdea): ReelItems {
  const sequence: RouletteIdea[] = [];
  let currentId = finalPick.id;
  for (let index = 0; index < REEL_ITEM_COUNT - 1; index += 1) {
    const next = randomPick(ideas, currentId) ?? finalPick;
    sequence.push(next);
    currentId = next.id;
  }
  sequence.push(finalPick);
  return sequence;
}

function animate(animation: Animated.CompositeAnimation): Promise<boolean> {
  return new Promise((resolve) => {
    animation.start(({ finished }) => resolve(finished));
  });
}

export function IdeaRoulette({
  activeThemes,
  preferredThemeId,
  onSelectionChange,
  onRollingChange,
}: Props) {
  const activeThemeIds = useMemo(
    () => new Set(activeThemes.map((promptTheme) => promptTheme.id)),
    [activeThemes],
  );
  const activeIdeas = useMemo(() => {
    const filtered = rouletteIdeas.filter((idea) => activeThemeIds.has(idea.theme.id));
    if (filtered.length > 0) return filtered;
    return FALLBACK_IDEAS.length > 0 ? FALLBACK_IDEAS : rouletteIdeas;
  }, [activeThemeIds]);
  const [selection, setSelection] = useState<RouletteIdea | null>(() =>
    randomPick(activeIdeas),
  );
  const [styleHeld, setStyleHeld] = useState(false);
  const [subjectHeld, setSubjectHeld] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [styleItems, setStyleItems] = useState<ReelItems>(selection ? [selection] : []);
  const [subjectItems, setSubjectItems] = useState<ReelItems>(selection ? [selection] : []);
  const styleOffset = useRef(new Animated.Value(0)).current;
  const subjectOffset = useRef(new Animated.Value(0)).current;
  const selectionRef = useRef(selection);
  const rollingRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const rollingTargetRef = useRef<RouletteIdea | null>(null);
  const spinningSlotsRef = useRef<Slot[]>([]);
  const activeAnimationsRef = useRef(new Set<Animated.CompositeAnimation>());
  const mountedRef = useRef(true);

  const lastSyncedPreferredRef = useRef<RouletteTheme['id'] | null | undefined>(preferredThemeId);

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  useEffect(() => {
    const selectionValid = Boolean(selection && activeThemeIds.has(selection.theme.id));
    const preferredChanged =
      Boolean(preferredThemeId) &&
      preferredThemeId !== lastSyncedPreferredRef.current &&
      activeThemeIds.has(preferredThemeId!);
    lastSyncedPreferredRef.current = preferredThemeId;

    if (selectionValid && !preferredChanged) return;

    const pool = preferredChanged
      ? activeIdeas.filter((idea) => idea.theme.id === preferredThemeId)
      : activeIdeas;
    const next = randomPick(pool.length > 0 ? pool : activeIdeas, selection?.id);
    if (!next) return;

    activeAnimationsRef.current.forEach((animation) => animation.stop());
    activeAnimationsRef.current.clear();
    styleOffset.stopAnimation();
    subjectOffset.stopAnimation();
    rollingTargetRef.current = null;
    spinningSlotsRef.current = [];
    stopRequestedRef.current = false;
    if (rollingRef.current) {
      rollingRef.current = false;
      setRolling(false);
      onRollingChange?.(false);
    }

    if (!activeIdeas.some((idea) => idea.style === selection?.style)) {
      setStyleHeld(false);
    }
    if (!activeIdeas.some((idea) => idea.subject === selection?.subject)) {
      setSubjectHeld(false);
    }

    selectionRef.current = next;
    setSelection(next);
    setStyleItems([next]);
    setSubjectItems([next]);
    styleOffset.setValue(0);
    subjectOffset.setValue(0);
  }, [activeIdeas, activeThemeIds, onRollingChange, preferredThemeId, selection, styleOffset, subjectOffset]);

  useEffect(() => {
    onSelectionChange(selection);
  }, [onSelectionChange, selection]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeAnimationsRef.current.forEach((animation) => animation.stop());
      activeAnimationsRef.current.clear();
      styleOffset.stopAnimation();
      subjectOffset.stopAnimation();
    };
  }, [styleOffset, subjectOffset]);

  const finishRoll = useCallback((finalPick: RouletteIdea) => {
    selectionRef.current = finalPick;
    setSelection(finalPick);
    setStyleItems([finalPick]);
    setSubjectItems([finalPick]);
    styleOffset.setValue(0);
    subjectOffset.setValue(0);
    rollingTargetRef.current = null;
    spinningSlotsRef.current = [];
    stopRequestedRef.current = false;
    rollingRef.current = false;
    setRolling(false);
    onRollingChange?.(false);
  }, [onRollingChange, styleOffset, subjectOffset]);

  const settleReel = useCallback((offset: Animated.Value, target: number) => {
    const spring = Animated.spring(offset, {
      toValue: target,
      tension: 210,
      friction: 12,
      useNativeDriver: true,
    });
    activeAnimationsRef.current.add(spring);
    return animate(spring).then((finished) => {
      activeAnimationsRef.current.delete(spring);
      return finished;
    });
  }, []);

  const runReel = useCallback(
    async (slot: Slot, items: ReelItems, duration: number): Promise<boolean> => {
      const offset = slot === 'style' ? styleOffset : subjectOffset;
      const target = -REEL_ROW_HEIGHT * (items.length - 1);
      const spin = Animated.timing(offset, {
        toValue: target,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      });
      activeAnimationsRef.current.add(spin);
      const spun = await animate(spin);
      activeAnimationsRef.current.delete(spin);
      if (!spun || stopRequestedRef.current || !mountedRef.current) return false;

      const bounce = Animated.timing(offset, {
        toValue: target - theme.spacing.xs,
        duration: theme.spacing.xl * 4,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      });
      activeAnimationsRef.current.add(bounce);
      const bounced = await animate(bounce);
      activeAnimationsRef.current.delete(bounce);
      if (!bounced || stopRequestedRef.current || !mountedRef.current) return false;

      const settled = await settleReel(offset, target);
      if (!settled || stopRequestedRef.current || !mountedRef.current) return false;
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      }
      return true;
    },
    [settleReel, styleOffset, subjectOffset],
  );

  const stopRolling = useCallback(() => {
    const finalPick = rollingTargetRef.current;
    if (!finalPick || !rollingRef.current) return;
    stopRequestedRef.current = true;
    activeAnimationsRef.current.forEach((animation) => animation.stop());
    activeAnimationsRef.current.clear();

    const tasks = spinningSlotsRef.current.map((slot) => {
      const offset = slot === 'style' ? styleOffset : subjectOffset;
      const items = slot === 'style' ? styleItems : subjectItems;
      const target = -REEL_ROW_HEIGHT * (items.length - 1);
      return settleReel(offset, target);
    });
    void Promise.all(tasks).then(() => {
      if (mountedRef.current) finishRoll(finalPick);
    });
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }
  }, [finishRoll, settleReel, styleItems, styleOffset, subjectItems, subjectOffset]);

  const spin = useCallback(async () => {
    if (rollingRef.current || (styleHeld && subjectHeld)) return;
    const current = selectionRef.current;
    const filteredCandidates = activeIdeas.filter(
      (idea) =>
        (!styleHeld || idea.style === current?.style) &&
        (!subjectHeld || idea.subject === current?.subject),
    );
    const candidates = filteredCandidates.length > 0 ? filteredCandidates : activeIdeas;
    const finalPick = randomPick(candidates, current?.id);
    if (!finalPick) return;

    const sequence = makeSequence(candidates, finalPick);
    const spinningSlots: Slot[] = [];
    if (!styleHeld) {
      setStyleItems(sequence);
      styleOffset.setValue(0);
      spinningSlots.push('style');
    } else {
      setStyleItems(current ? [current] : [finalPick]);
      styleOffset.setValue(0);
    }
    if (!subjectHeld) {
      setSubjectItems(sequence);
      subjectOffset.setValue(0);
      spinningSlots.push('subject');
    } else {
      setSubjectItems(current ? [current] : [finalPick]);
      subjectOffset.setValue(0);
    }

    if (spinningSlots.length === 0) return;
    rollingRef.current = true;
    stopRequestedRef.current = false;
    rollingTargetRef.current = finalPick;
    spinningSlotsRef.current = spinningSlots;
    setRolling(true);
    onRollingChange?.(true);
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync().catch(() => undefined);
    }

    const runs = spinningSlots.map((slot) =>
      runReel(
        slot,
        sequence,
        slot === 'subject' && spinningSlots.includes('style')
          ? SUBJECT_SPIN_DURATION
          : STYLE_SPIN_DURATION,
      ),
    );
    await Promise.all(runs);
    if (!mountedRef.current || stopRequestedRef.current) return;
    finishRoll(finalPick);
  }, [
    activeIdeas,
    finishRoll,
    onRollingChange,
    runReel,
    styleHeld,
    styleOffset,
    subjectHeld,
    subjectOffset,
  ]);

  const selectedStyle = selection?.style ?? FALLBACK_IDEAS[0]?.style ?? 'Minimal Line Art';
  const selectedSubject = selection?.subject ?? FALLBACK_IDEAS[0]?.subject ?? 'Familiar Cat';

  return (
    <View style={styles.console}>
      <View style={styles.consoleHeader}>
        <View>
          <Text style={styles.consoleEyebrow}>IDEA ROULETTE</Text>
          <Text style={styles.consoleTitle}>Pick your next sketch</Text>
        </View>
        <View style={styles.readyIndicator}>
          <View style={[styles.readyDot, rolling && styles.readyDotActive]} />
          <Text style={styles.readyText}>{rolling ? 'SPINNING' : 'READY'}</Text>
        </View>
      </View>

      <View style={styles.drums}>
        <SlotDrum
          label="STYLE"
          value={selectedStyle}
          slot="style"
          items={styleItems}
          offset={styleOffset}
          held={styleHeld}
          disabled={rolling}
          onToggleHold={() => setStyleHeld((held) => !held)}
        />
        <SlotDrum
          label="SUBJECT"
          value={selectedSubject}
          slot="subject"
          items={subjectItems}
          offset={subjectOffset}
          held={subjectHeld}
          disabled={rolling}
          onToggleHold={() => setSubjectHeld((held) => !held)}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={rolling ? 'Stop slot machine' : 'Spin slot machine'}
        accessibilityHint={
          styleHeld && subjectHeld
            ? 'Unlock at least one reel before spinning'
            : 'Spin the unlocked prompt reels'
        }
        accessibilityState={{ disabled: !rolling && styleHeld && subjectHeld }}
        disabled={!rolling && styleHeld && subjectHeld}
        onPress={rolling ? stopRolling : () => void spin()}
        style={({ pressed }) => [
          styles.spinButton,
          rolling && styles.stopButton,
          pressed && styles.spinButtonPressed,
          !rolling && styleHeld && subjectHeld && styles.spinButtonDisabled,
        ]}
      >
        <Ionicons
          name={rolling ? 'stop' : 'play'}
          size={theme.typography.section.fontSize}
          color={theme.colors.surface}
        />
        <Text style={styles.spinButtonText}>{rolling ? 'STOP' : 'SPIN'}</Text>
        {!rolling ? <Text style={styles.spinHint}>LET'S DRAW</Text> : null}
      </Pressable>
    </View>
  );
}

function SlotDrum({
  label,
  value,
  slot,
  items,
  offset,
  held,
  disabled,
  onToggleHold,
}: {
  label: string;
  value: string;
  slot: Slot;
  items: ReelItems;
  offset: Animated.Value;
  held: boolean;
  disabled: boolean;
  onToggleHold: () => void;
}) {
  return (
    <View style={[styles.drum, held && styles.drumHeld]}>
      <View style={styles.drumHeader}>
        <View style={styles.drumLabelGroup}>
          <View style={[styles.drumMarker, held && styles.drumMarkerHeld]} />
          <Text style={styles.drumLabel}>{label}</Text>
        </View>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={`${held ? 'Unlock' : 'Hold'} ${label.toLowerCase()} reel`}
          accessibilityState={{ checked: held, disabled }}
          disabled={disabled}
          onPress={onToggleHold}
          style={({ pressed }) => [
            styles.holdButton,
            held && styles.holdButtonOn,
            pressed && !disabled && styles.holdButtonPressed,
          ]}
        >
          <Ionicons
            name={held ? 'lock-closed' : 'hand-left-outline'}
            size={theme.typography.caption.fontSize - 1}
            color={held ? theme.colors.surface : theme.colors.inkPrimary}
          />
          <Text numberOfLines={1} style={[styles.holdText, held && styles.holdTextOn]}>
            {held ? 'LOCKED' : 'HOLD'}
          </Text>
        </Pressable>
      </View>
      <View style={styles.reelViewport}>
        <Animated.View style={[styles.reelStrip, { transform: [{ translateY: offset }] }]}>
          {(items.length > 0 ? items : []).map((idea, index) => (
            <View key={`${idea.id}-${index}`} style={styles.reelRow}>
              <Text
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={styles.reelText}
              >
                {slot === 'style' ? idea.style : idea.subject}
              </Text>
            </View>
          ))}
          {items.length === 0 ? (
            <View style={styles.reelRow}>
              <Text
                numberOfLines={2}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={styles.reelText}
              >
                {value}
              </Text>
            </View>
          ) : null}
        </Animated.View>
        <LinearGradient
          pointerEvents="none"
          colors={[theme.colors.surface, theme.colors.transparent]}
          style={styles.reelFadeTop}
        />
        <LinearGradient
          pointerEvents="none"
          colors={[theme.colors.transparent, theme.colors.surface]}
          style={styles.reelFadeBottom}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  console: {
    padding: theme.spacing.md,
    gap: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.inkSecondary,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.inkPrimary,
  },
  consoleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  consoleEyebrow: {
    ...theme.typography.caption,
    color: theme.colors.accent,
  },
  consoleTitle: {
    ...theme.typography.section,
    color: theme.colors.surface,
  },
  readyIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  readyDot: {
    width: theme.spacing.xs + 2,
    height: theme.spacing.xs + 2,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.success,
  },
  readyDotActive: {
    backgroundColor: theme.colors.accent,
  },
  readyText: {
    ...theme.typography.caption,
    color: theme.colors.surfaceMuted,
  },
  drums: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  drum: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surface,
  },
  drumHeld: {
    borderWidth: 1.5,
    borderColor: theme.colors.accent,
  },
  drumHeader: {
    minHeight: theme.spacing.xl + theme.spacing.sm + theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
  },
  drumLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    flexShrink: 1,
    minWidth: 0,
  },
  drumMarker: {
    width: theme.spacing.xs,
    height: theme.spacing.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.inkSecondary,
  },
  drumMarkerHeld: {
    backgroundColor: theme.colors.accent,
  },
  drumLabel: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
    flexShrink: 1,
  },
  holdButton: {
    minHeight: theme.spacing.xl,
    paddingHorizontal: theme.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs / 2,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceMuted,
    flexShrink: 0,
  },
  holdButtonOn: {
    backgroundColor: theme.colors.inkPrimary,
  },
  holdButtonPressed: {
    opacity: 0.72,
  },
  holdText: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
    fontSize: theme.typography.caption.fontSize - theme.spacing.xs / 2,
  },
  holdTextOn: {
    color: theme.colors.surface,
  },
  reelViewport: {
    height: REEL_ROW_HEIGHT,
    overflow: 'hidden',
    justifyContent: 'flex-start',
    backgroundColor: theme.colors.surface,
  },
  reelStrip: {
    alignItems: 'stretch',
  },
  reelRow: {
    height: REEL_ROW_HEIGHT,
    paddingHorizontal: theme.spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reelText: {
    ...theme.typography.roulettePrompt,
    fontSize: theme.typography.roulettePrompt.fontSize - theme.spacing.sm,
    lineHeight: theme.typography.roulettePrompt.lineHeight - theme.spacing.sm - 2,
    color: theme.colors.inkPrimary,
    textAlign: 'center',
  },
  reelFadeTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: theme.spacing.sm,
  },
  reelFadeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: theme.spacing.sm,
  },
  spinButton: {
    minHeight: theme.spacing.xl * 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
  },
  stopButton: {
    backgroundColor: theme.colors.inkSecondary,
  },
  spinButtonPressed: {
    transform: [{ scale: 0.985 }],
  },
  spinButtonDisabled: {
    opacity: 0.5,
  },
  spinButtonText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
    letterSpacing: theme.spacing.xs / 2,
  },
  spinHint: {
    ...theme.typography.caption,
    color: theme.colors.surface,
    opacity: 0.9,
  },
});
