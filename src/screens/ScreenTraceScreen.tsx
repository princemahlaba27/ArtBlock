import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import Slider from '@react-native-community/slider';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Image, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { theme } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';
import {
  markFreeTraceUsed,
  markTraceCompleted,
} from '../storage/preferences';

type Props = NativeStackScreenProps<RootStackParamList, 'ScreenTrace'>;
type BrightnessModule = typeof import('expo-brightness');

export function ScreenTraceScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [isLocked, setIsLocked] = useState(true);
  const [opacity, setOpacity] = useState(0.78);
  const [exitAsk, setExitAsk] = useState(false);
  const [finished, setFinished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const brightnessModule = useRef<BrightnessModule | null>(null);
  const previousBrightness = useRef<number | null>(null);
  const allowLeave = useRef(false);
  const traceStartedAtRef = useRef(Date.now());
  const hasInteractedRef = useRef(false);
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const markInteracted = useCallback(() => {
    hasInteractedRef.current = true;
  }, []);

  const shouldConfirmExit = useCallback(() => {
    const elapsed = Date.now() - traceStartedAtRef.current;
    return hasInteractedRef.current || elapsed >= 10_000;
  }, []);

  const referenceUris =
    route.params.mode === 'spread' && route.params.slots?.length
      ? route.params.slots.filter((uri): uri is string => Boolean(uri))
      : route.params.imageUri
        ? [route.params.imageUri]
        : [];
  const canvasWidth = Math.min(width - theme.spacing.xl * 2, 480);
  const canvasHeight = Math.min(height * 0.62, 620);

  const pinch = Gesture.Pinch()
    .enabled(!isLocked)
    .onUpdate((event) => {
      scale.value = Math.min(3.2, Math.max(0.45, savedScale.value * event.scale));
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      runOnJS(markInteracted)();
    });
  const pan = Gesture.Pan()
    .enabled(!isLocked)
    .onUpdate((event) => {
      translateX.value = Math.min(180, Math.max(-180, savedX.value + event.translationX));
      translateY.value = Math.min(220, Math.max(-220, savedY.value + event.translationY));
    })
    .onEnd(() => {
      savedX.value = translateX.value;
      savedY.value = translateY.value;
      runOnJS(markInteracted)();
    });
  const gesture = Gesture.Simultaneous(pinch, pan);
  const referenceStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  useFocusEffect(
    useCallback(() => {
      let active = true;
      traceStartedAtRef.current = Date.now();
      void markFreeTraceUsed().catch((cause: unknown) => {
        console.warn('Screen trace usage could not be recorded.', cause);
      });

      if (Platform.OS !== 'web') {
        void (async () => {
          try {
            const brightness = await import('expo-brightness');
            const original = await brightness.getBrightnessAsync();
            if (!active) return;
            brightnessModule.current = brightness;
            previousBrightness.current = original;
            await brightness.setBrightnessAsync(1);
          } catch (cause: unknown) {
            if (active) {
              console.warn('Screen brightness could not be increased.', cause);
              setError('For a brighter lightbox, increase your device brightness.');
            }
          }
        })();
      }

      return () => {
        active = false;
        const brightness = brightnessModule.current;
        const original = previousBrightness.current;
        brightnessModule.current = null;
        previousBrightness.current = null;
        if (brightness && original !== null) {
          void brightness.setBrightnessAsync(original).catch((cause: unknown) => {
            console.warn('Previous screen brightness could not be restored.', cause);
          });
        }
      };
    }, []),
  );

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (allowLeave.current || finished || !shouldConfirmExit()) return;
      event.preventDefault();
      setExitAsk(true);
    });
    return unsubscribe;
  }, [finished, navigation, shouldConfirmExit]);

  const leaveScreen = () => {
    setExitAsk(false);
    allowLeave.current = true;
    navigation.navigate('Studio');
  };

  const handleExitPress = () => {
    if (!finished && shouldConfirmExit()) {
      setExitAsk(true);
      return;
    }
    leaveScreen();
  };

  const finishDrawing = async () => {
    if (saving || finished) return;
    setSaving(true);
    setError(null);
    try {
      await markTraceCompleted();
      setFinished(true);
    } catch (cause: unknown) {
      console.warn('Screen trace completion could not be saved.', cause);
      setError('Your progress could not be saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + theme.spacing.md,
          paddingBottom: insets.bottom + theme.spacing.md,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Exit drawing"
            onPress={handleExitPress}
            style={styles.exitButton}
          >
            <Ionicons name="chevron-back" size={theme.typography.title.fontSize} color={theme.colors.inkPrimary} />
          </Pressable>
        </View>
        <Text numberOfLines={1} style={styles.heading}>Screen Mode</Text>
        <View style={styles.headerRight}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Finish drawing"
            disabled={saving || finished}
            onPress={() => void finishDrawing()}
            style={({ pressed }) => [styles.finishButton, pressed && styles.pressed]}
          >
            <Text style={styles.finishText}>{saving ? 'Saving…' : 'Finish'}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.instructions}>
        <Text style={styles.instructionText}>Place your paper over the screen and trace.</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      <View style={styles.canvas}>
        <GestureDetector gesture={gesture}>
          <Animated.View
            style={[
              styles.reference,
              { width: canvasWidth, height: canvasHeight, opacity },
              referenceStyle,
            ]}
          >
            {route.params.mode === 'spread' && route.params.slots?.length ? (
              <View style={styles.spread}>
                {route.params.slots.map((uri, index) => (
                  <View key={`${uri ?? 'empty'}-${index}`} style={styles.spreadCell}>
                    {uri ? (
                      <Image accessibilityIgnoresInvertColors source={{ uri }} style={styles.referenceImage} resizeMode="contain" />
                    ) : (
                      <Text style={styles.prompt}>{route.params.prompts[index] ?? ''}</Text>
                    )}
                  </View>
                ))}
              </View>
            ) : referenceUris.length > 0 ? (
              <Image
                accessibilityIgnoresInvertColors
                source={{ uri: referenceUris[0] }}
                style={styles.referenceImage}
                resizeMode="contain"
              />
            ) : (
              <Text style={styles.prompt}>{route.params.prompts.join(' · ') || route.params.title}</Text>
            )}
          </Animated.View>
        </GestureDetector>
      </View>

      <View style={styles.controls}>
        <View style={styles.controlHeader}>
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={isLocked ? 'Unlock image' : 'Lock image'}
            accessibilityState={{ checked: isLocked }}
            onPress={() => {
              markInteracted();
              setIsLocked((locked) => !locked);
            }}
            style={[styles.lockButton, isLocked && styles.lockButtonOn]}
          >
            <Ionicons
              name={isLocked ? 'lock-closed' : 'lock-open-outline'}
              size={theme.typography.body.fontSize}
              color={isLocked ? theme.colors.surface : theme.colors.inkPrimary}
            />
            <Text style={[styles.lockLabel, isLocked && styles.lockLabelOn]}>Lock</Text>
          </Pressable>
          <View style={styles.opacityHeading}>
            <View style={styles.opacityLabelGroup}>
              <Ionicons
                name="contrast-outline"
                size={theme.typography.body.fontSize}
                color={theme.colors.inkPrimary}
              />
              <Text style={styles.opacityLabel}>Opacity</Text>
            </View>
            <Text style={styles.percent}>{Math.round(opacity * 100)}%</Text>
          </View>
        </View>
        <Slider
          accessibilityLabel="Reference image opacity"
          minimumValue={0.1}
          maximumValue={1}
          step={0.01}
          value={opacity}
          onValueChange={(next) => {
            markInteracted();
            setOpacity(next);
          }}
          minimumTrackTintColor={theme.colors.accent}
          maximumTrackTintColor={theme.colors.border}
          thumbTintColor={theme.colors.inkPrimary}
        />
      </View>

      <Modal visible={exitAsk} transparent animationType="fade" onRequestClose={() => setExitAsk(false)}>
        <View style={styles.exitBackdrop}>
          <View style={styles.exitCard}>
            <Text style={styles.exitTitle}>You haven't finished your drawing yet</Text>
            <Text style={styles.exitBody}>Are you sure you want to exit and lose your current progress?</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setExitAsk(false)}
              style={styles.keepButton}
            >
              <Text style={styles.keepText}>Keep Drawing</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={leaveScreen} style={styles.leaveButton}>
              <Text style={styles.leaveText}>Exit</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {finished ? (
        <View style={styles.finishedOverlay}>
          <View style={styles.finishedCard}>
            <Text style={styles.finishedTitle}>Art block cured</Text>
            <Text style={styles.finishedBody}>Your trace is finished. Take a moment to enjoy what you made.</Text>
            <Pressable accessibilityRole="button" onPress={leaveScreen} style={styles.finishButton}>
              <Text style={styles.finishText}>Back to Studio</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.spacing.lg,
  },
  header: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flex: 1,
    alignItems: 'flex-start',
  },
  headerRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
  exitButton: {
    width: theme.spacing.xl + theme.spacing.md,
    height: theme.spacing.xl + theme.spacing.md,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  heading: {
    ...theme.typography.section,
    color: theme.colors.inkPrimary,
    textAlign: 'center',
  },
  controlHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  lockButton: {
    minWidth: theme.spacing.xl,
    minHeight: theme.spacing.xl + theme.spacing.xs,
    paddingHorizontal: theme.spacing.md - theme.spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.xs,
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  lockButtonOn: {
    backgroundColor: theme.colors.inkPrimary,
    borderColor: theme.colors.inkPrimary,
  },
  lockLabel: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
  },
  lockLabelOn: {
    color: theme.colors.surface,
  },
  instructions: {
    alignItems: 'center',
    gap: theme.spacing.xs,
    marginTop: theme.spacing.md,
  },
  instructionText: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
    textAlign: 'center',
  },
  error: {
    ...theme.typography.caption,
    color: theme.colors.accent,
    textAlign: 'center',
  },
  canvas: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: theme.colors.surface,
  },
  reference: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  referenceImage: {
    width: '100%',
    height: '100%',
  },
  spread: {
    width: '100%',
    height: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  spreadCell: {
    width: '50%',
    height: '50%',
    padding: theme.spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prompt: {
    ...theme.typography.section,
    color: theme.colors.inkPrimary,
    textAlign: 'center',
  },
  controls: {
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  opacityHeading: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.sm,
  },
  opacityLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  opacityLabel: {
    ...theme.typography.body,
    color: theme.colors.inkPrimary,
  },
  percent: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  finishButton: {
    minHeight: theme.spacing.xl + theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.inkPrimary,
  },
  finishText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
  },
  pressed: {
    opacity: 0.8,
  },
  exitBackdrop: {
    flex: 1,
    paddingHorizontal: theme.spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.hudDark,
  },
  exitCard: {
    width: '100%',
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
  },
  exitTitle: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  exitBody: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  keepButton: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surfaceMuted,
  },
  keepText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  leaveButton: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
  },
  leaveText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
  },
  finishedOverlay: {
    ...StyleSheet.absoluteFill,
    padding: theme.spacing.lg,
    justifyContent: 'center',
    backgroundColor: theme.colors.hudDark,
  },
  finishedCard: {
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
  },
  finishedTitle: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  finishedBody: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
});
