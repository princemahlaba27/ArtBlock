import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, SvgXml } from 'react-native-svg';
import Slider from '@react-native-community/slider';

import { type LineMode } from '../data/rouletteData';
import { theme } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';
import { toLineArt, toPhotoOverlay } from '../runtime/lineArt';
import { isPreviewDevice } from '../runtime/previewDevice';
import { listSketches } from '../storage/sketchbook';
import { markFreeTraceUsed, markTraceCompleted } from '../storage/preferences';

type Props = NativeStackScreenProps<RootStackParamList, 'Trace'>;
type TraceMode = 'camera' | 'screen';

const SIMULATOR_PHOTO_URI = 'simulator://artblock/drawing-placeholder';
const RECORDING_DURATION = 15;
const INK_EDGE = theme.colors.inkPrimary;
const NEON_EDGE = theme.colors.accent;
const TRACE_MODES: { id: LineMode; label: string }[] = [
  { id: 'normal', label: 'Photo' },
  { id: 'ink', label: 'Ink' },
  { id: 'neon', label: 'Neon' },
];
function CloseIcon({ color }: { color: string }) {
  return (
    <Svg width={theme.spacing.xl} height={theme.spacing.xl} viewBox="0 0 24 24">
      <Path d="M6 6 L18 18 M18 6 L6 18" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
}

function LockIcon({ color, closed }: { color: string; closed: boolean }) {
  return (
    <Svg width={theme.spacing.xl} height={theme.spacing.xl} viewBox="0 0 24 24">
      <Path
        d={closed ? 'M8 11 V8 a4 4 0 0 1 8 0 V11' : 'M8 11 V8 a4 4 0 0 1 7.2-2.4'}
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M7 11 H17 V19 a2 2 0 0 1-2 2 H9 a2 2 0 0 1-2-2 Z"
        stroke={color}
        strokeWidth={1.8}
        fill="none"
      />
    </Svg>
  );
}

export function ARCameraTraceScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const isSimulator = isPreviewDevice();
  const { width, height } = useWindowDimensions();
  const cameraRef = useRef<CameraView>(null);
  const startedAt = useRef(Date.now());
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraReady, setCameraReady] = useState(isSimulator);
  const [selectedMode, setSelectedMode] = useState<TraceMode | null>(null);
  const [flashMode, setFlashMode] = useState<'torch' | 'off'>('off');
  const [cameraFacing, setCameraFacing] = useState<'back' | 'front'>('back');
  const [cameraMode, setCameraMode] = useState<'picture' | 'video'>('picture');
  const [isLocked, setIsLocked] = useState(false);
  const [opacity, setOpacity] = useState(0.45);
  const [lineMode, setLineMode] = useState<LineMode>('normal');
  const [lineArt, setLineArt] = useState<Record<string, string>>({});
  const [photoOverlay, setPhotoOverlay] = useState<Record<string, string>>({});
  const [capturing, setCapturing] = useState(false);
  const [recordRequested, setRecordRequested] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingUri, setRecordingUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const [badgeLine, setBadgeLine] = useState('Day 1 Complete • Novice Badge Earned');
  const [exitAsk, setExitAsk] = useState(false);
  const [focusLocked] = useState(true);
  const allowLeave = useRef(false);
  const recordingRef = useRef(false);
  const hudStartedAtRef = useRef<number | null>(null);
  const hasInteractedRef = useRef(false);
  const selectedModeRef = useRef<TraceMode | null>(null);
  selectedModeRef.current = selectedMode;

  const markInteracted = useCallback(() => {
    hasInteractedRef.current = true;
  }, []);

  useFocusEffect(
    useCallback(() => {
      setCapturing(false);
      if (isPreviewDevice()) setCameraReady(true);
    }, []),
  );

  const showingHud = selectedMode === 'camera' && (isSimulator || Boolean(permission?.granted));

  useEffect(() => {
    if (!showingHud) {
      hudStartedAtRef.current = null;
      return;
    }
    hudStartedAtRef.current = Date.now();
    void markFreeTraceUsed();
  }, [showingHud]);

  useEffect(() => {
    if (!showingHud || !isFocused || cameraReady || isSimulator || error) return;
    const fallbackTimer = setTimeout(() => {
      setCameraReady(true);
    }, 1000);
    return () => clearTimeout(fallbackTimer);
  }, [cameraFacing, cameraMode, cameraReady, error, isFocused, isSimulator, showingHud]);

  const referenceUris = useMemo(() => {
    const slots = (route.params.slots ?? []).filter((uri): uri is string => Boolean(uri));
    const all = route.params.imageUri ? [route.params.imageUri, ...slots] : slots;
    return [...new Set(all)];
  }, [route.params.imageUri, route.params.slots]);

  useEffect(() => {
    if (referenceUris.length === 0) return;
    let cancelled = false;
    void (async () => {
      const [lineEntries, photoEntries] = await Promise.all([
        Promise.all(
          referenceUris.flatMap((uri) =>
            [INK_EDGE, NEON_EDGE].map(async (edge) => {
              const art = await toLineArt(uri, edge);
              return [`${edge}|${uri}`, art] as const;
            }),
          ),
        ),
        Promise.all(
          referenceUris.map(async (uri) => {
            const overlay = await toPhotoOverlay(uri);
            return [uri, overlay] as const;
          }),
        ),
      ]);
      if (!cancelled) {
        setLineArt(Object.fromEntries(lineEntries));
        setPhotoOverlay(Object.fromEntries(photoEntries));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [referenceUris]);

  useEffect(() => {
    if (!recordRequested || cameraMode !== 'video' || !cameraReady || isSimulator) return;
    const camera = cameraRef.current;
    if (!camera) {
      setError('The camera is not ready to record.');
      setRecordRequested(false);
      setCameraMode('picture');
      return;
    }

    let active = true;
    recordingRef.current = true;
    setRecording(true);
    void camera.recordAsync({ maxDuration: RECORDING_DURATION })
      .then((result) => {
        if (active && result?.uri) setRecordingUri(result.uri);
      })
      .catch((cause: unknown) => {
        if (active) {
          console.warn('Drawing clip could not be recorded.', cause);
          setError('The clip could not be recorded. Please try again.');
        }
      })
      .finally(() => {
        if (!active) return;
        recordingRef.current = false;
        setRecording(false);
        setRecordRequested(false);
        setCameraMode('picture');
      });

    return () => {
      active = false;
      if (recordingRef.current) camera.stopRecording();
    };
  }, [cameraMode, cameraReady, isSimulator, recordRequested]);

  const stencilWidth = Math.min(width * 0.82, 340);
  const stencilHeight = Math.min(height * 0.56, 500);

  const svg = useMemo(() => {
    const ink = lineMode === 'neon' ? theme.colors.accent : theme.colors.inkPrimary;
    const lines = (route.params.prompts ?? []).map((prompt, index) => {
      const safe = prompt.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      return `<text x="28" y="${78 + index * 78}" font-size="26" fill="${ink}">${safe}</text>`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 420">${lines.join('')}</svg>`;
  }, [lineMode, route.params.prompts]);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const rotation = useSharedValue(0);
  const savedRotation = useSharedValue(0);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .enabled(!isLocked)
    .onUpdate((event) => {
      const next = savedScale.value * event.scale;
      scale.value = Math.min(3.2, Math.max(0.45, next));
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      runOnJS(markInteracted)();
    });

  const rotate = Gesture.Rotation()
    .enabled(!isLocked)
    .onUpdate((event) => {
      rotation.value = savedRotation.value + event.rotation;
    })
    .onEnd(() => {
      savedRotation.value = rotation.value;
      runOnJS(markInteracted)();
    });

  const drag = Gesture.Pan()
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

  const gesture = Gesture.Simultaneous(pinch, rotate, drag);

  const stencilStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { rotate: `${rotation.value}rad` },
      { scale: scale.value },
    ],
  }));

  const finish = async () => {
    if ((!isSimulator && !cameraReady) || capturing || celebrating) return;
    setError(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    try {
      const saved = await listSketches();
      setBadgeLine(
        saved.length === 0
          ? 'Day 1 Complete • Novice Badge Earned'
          : `${saved.length + 1} drawings done`,
      );
    } catch {
      setBadgeLine('Day 1 Complete • Novice Badge Earned');
    }
    setCelebrating(true);
  };

  const snapDrawing = async () => {
    if (capturing) return;
    if (!isSimulator && (!cameraRef.current || !cameraReady)) return;
    setError(null);
    setCapturing(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    const seconds = Math.max(0, Math.round((Date.now() - startedAt.current) / 1000));
    const openReveal = (photoUri: string) => {
      allowLeave.current = true;
      void markTraceCompleted();
      navigation.reset({
        index: 1,
        routes: [
          { name: 'Studio' },
          {
            name: 'Reveal',
            params: {
              title: route.params.title,
              svg,
              photoUri,
              seconds,
              duration: seconds,
              imageUri: route.params.imageUri,
              referenceUri: route.params.imageUri,
            },
          },
        ],
      });
    };
    if (isSimulator) {
      openReveal(SIMULATOR_PHOTO_URI);
      return;
    }
    const camera = cameraRef.current;
    if (!camera) {
      setCapturing(false);
      return;
    }
    await new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setTimeout(resolve, 80));
      });
    });
    try {
      const photo = await camera.takePictureAsync({ quality: 0.85 });
      if (!photo?.uri) throw new Error('The photo did not save.');
      openReveal(photo.uri);
    } catch {
      setCapturing(false);
      setError('The photo did not save. Hold still and tap Snap your drawing again.');
    }
  };

  const leaveTrace = useCallback(() => {
    setExitAsk(false);
    allowLeave.current = true;
    navigation.navigate('Studio');
  }, [navigation]);

  const shouldConfirmExit = useCallback(() => {
    if (!selectedModeRef.current) return false;
    const elapsed = hudStartedAtRef.current ? Date.now() - hudStartedAtRef.current : 0;
    return hasInteractedRef.current || elapsed >= 10_000;
  }, []);

  const confirmExit = useCallback(() => {
    if (!shouldConfirmExit()) {
      leaveTrace();
      return;
    }
    if (Platform.OS === 'web') {
      setExitAsk(true);
      return;
    }
    Alert.alert("You haven't finished your drawing yet", 'Are you sure you want to exit and lose your current progress?', [
      { text: 'Keep Drawing', style: 'cancel' },
      { text: 'Exit', style: 'destructive', onPress: leaveTrace },
    ]);
  }, [leaveTrace, shouldConfirmExit]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (allowLeave.current || !shouldConfirmExit()) return;
      event.preventDefault();
      confirmExit();
    });
    return unsubscribe;
  }, [confirmExit, navigation, shouldConfirmExit]);

  const chooseTraceMode = (mode: TraceMode) => {
    if (mode === 'screen') {
      navigation.replace('ScreenTrace', route.params);
      return;
    }
    setSelectedMode('camera');
  };

  const toggleRecording = () => {
    if (recording) {
      cameraRef.current?.stopRecording();
      return;
    }
    if (isSimulator || !cameraReady || capturing) return;
    setError(null);
    setRecordRequested(true);
    setCameraReady(false);
    setCameraMode('video');
  };

  const toggleCameraFacing = () => {
    if (recording || capturing) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setFlashMode('off');
    setCameraReady(false);
    setCameraFacing((facing) => (facing === 'back' ? 'front' : 'back'));
  };

  const overlayUri = (uri: string): string | null => {
    if (lineMode === 'normal') return photoOverlay[uri] ?? uri;
    const edge = lineMode === 'neon' ? NEON_EDGE : INK_EDGE;
    const cached = lineArt[`${edge}|${uri}`];
    if (!cached || cached === uri) return null;
    return cached;
  };
  const linesPending =
    lineMode !== 'normal' &&
    referenceUris.some((uri) => {
      const edge = lineMode === 'neon' ? NEON_EDGE : INK_EDGE;
      return lineArt[`${edge}|${uri}`] === undefined;
    });

  if (!selectedMode) {
    return (
      <View
        style={[
          styles.modeSelector,
          {
            paddingTop: insets.top + theme.spacing.xl,
            paddingBottom: insets.bottom + theme.spacing.xl,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => navigation.goBack()}
          style={styles.selectorBack}
        >
          <Ionicons name="chevron-back" size={theme.typography.section.fontSize} color={theme.colors.surface} />
          <Text style={styles.selectorBackText}>Back</Text>
        </Pressable>
        <View style={styles.selectorCopy}>
          <Text style={styles.selectorTitle}>How do you want to draw?</Text>
          <Text style={styles.selectorDescription}>
            Choose the setup that works best for your workspace.
          </Text>
        </View>
        <View style={styles.modeChoices}>
          <Pressable
            accessibilityRole="button"
            onPress={() => chooseTraceMode('camera')}
            style={({ pressed }) => [styles.modeChoice, pressed && styles.modeChoicePressed]}
          >
            <View style={styles.modeChoiceIcon}>
              <Ionicons name="camera-outline" size={theme.typography.title.fontSize} color={theme.colors.accent} />
            </View>
            <View style={styles.modeChoiceText}>
              <Text style={styles.modeChoiceTitle}>Draw with Camera</Text>
              <Text style={styles.modeChoiceDescription}>
                Set up your phone above the paper with a cup or tripod.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={theme.typography.body.fontSize} color={theme.colors.inkSecondary} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => chooseTraceMode('screen')}
            style={({ pressed }) => [styles.modeChoice, pressed && styles.modeChoicePressed]}
          >
            <View style={styles.modeChoiceIcon}>
              <Ionicons name="phone-portrait-outline" size={theme.typography.title.fontSize} color={theme.colors.accent} />
            </View>
            <View style={styles.modeChoiceText}>
              <Text style={styles.modeChoiceTitle}>Draw with Screen</Text>
              <Text style={styles.modeChoiceDescription}>
                Use your phone as a lightbox and lay paper directly over the screen.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={theme.typography.body.fontSize} color={theme.colors.inkSecondary} />
          </Pressable>
        </View>
      </View>
    );
  }

  if (!isSimulator && !permission) {
    return (
      <View
        style={[
          styles.permission,
          { paddingTop: insets.top + theme.spacing.xl, paddingBottom: insets.bottom + theme.spacing.xl },
        ]}
      >
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    );
  }

  if (!isSimulator && permission && !permission.granted) {
    return (
      <View
        style={[
          styles.permission,
          { paddingTop: insets.top + theme.spacing.xl, paddingBottom: insets.bottom + theme.spacing.xl },
        ]}
      >
        <Text style={styles.permissionTitle}>Camera needed</Text>
        <Text style={styles.permissionBody}>
          ArtBlock uses your camera to place line art on your paper so you can trace it.
        </Text>
        {permission.canAskAgain ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void requestPermission()}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Continue</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => void Linking.openSettings()}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Open Settings</Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.link}>
          <Text style={styles.linkText}>Back</Text>
        </Pressable>
      </View>
    );
  }

  const showStencil = !capturing;
  const readyToFinish = isSimulator || cameraReady;

  return (
    <View style={styles.root}>
      {isSimulator ? (
        <View style={styles.simulatorFeed}>
          {__DEV__ ? <Text style={styles.simulatorLabel}>Camera Feed (Simulator Mode)</Text> : null}
        </View>
      ) : isFocused ? (
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing={cameraFacing}
          enableTorch={flashMode === 'torch'}
          flash="off"
          // SDK 57: "on" focuses once and then locks. "off" lets the lens look again.
          autofocus={focusLocked ? 'on' : 'off'}
          mode={cameraMode}
          onCameraReady={() => setCameraReady(true)}
          onMountError={(event) => setError(event.message || 'The camera could not start.')}
        />
      ) : (
        <View style={styles.cameraFallback} />
      )}

      {showStencil ? (
        <GestureDetector gesture={gesture}>
          <View
            pointerEvents={isLocked ? 'none' : 'auto'}
            style={styles.gestureLayer}
            collapsable={false}
          >
            <Animated.View
              pointerEvents="none"
              style={[
                styles.stencil,
                lineMode === 'normal' && styles.photoBlend,
                stencilStyle,
                { opacity },
              ]}
            >
              {route.params.mode === 'single' && route.params.imageUri ? (
                overlayUri(route.params.imageUri) ? (
                  <Image
                    source={{ uri: overlayUri(route.params.imageUri) ?? '' }}
                    style={{ width: stencilWidth, height: stencilHeight, backgroundColor: theme.colors.transparent }}
                    resizeMode="contain"
                  />
                ) : (
                  <View style={{ width: stencilWidth, height: stencilHeight, backgroundColor: theme.colors.transparent }} />
                )
              ) : route.params.slots?.some(Boolean) || route.params.imageUri ? (
                <View style={{ width: stencilWidth, height: stencilHeight, flexDirection: 'row', flexWrap: 'wrap', backgroundColor: theme.colors.transparent }}>
                  {(route.params.slots?.length ? route.params.slots : [route.params.imageUri ?? null]).map(
                    (uri, index) => {
                      const resolved = uri ? overlayUri(uri) : null;
                      return (
                        <View key={`${uri ?? 'empty'}-${index}`} style={{ width: '50%', height: '50%', padding: 6, backgroundColor: theme.colors.transparent }}>
                          {resolved ? (
                            <Image
                              source={{ uri: resolved }}
                              style={{ width: '100%', height: '100%', backgroundColor: theme.colors.transparent }}
                              resizeMode="contain"
                            />
                          ) : null}
                        </View>
                      );
                    },
                  )}
                </View>
              ) : (
                <SvgXml xml={svg} width={stencilWidth} height={stencilHeight} />
              )}
            </Animated.View>
          </View>
        </GestureDetector>
      ) : null}

      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <View style={[styles.topBar, { paddingTop: insets.top + theme.spacing.md }]} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Leave tracing"
            onPress={confirmExit}
            style={styles.circle}
          >
            <CloseIcon color={theme.colors.surface} />
          </Pressable>
        </View>

        {!celebrating ? (
          <View style={[styles.dock, { bottom: Math.max(insets.bottom, theme.spacing.md) }]}>
            {linesPending ? <Text style={styles.hint}>Preparing lines…</Text> : null}
            {capturing ? <Text style={styles.hint}>Taking the photo…</Text> : null}
            {recording ? <Text style={styles.hint}>Recording a short clip…</Text> : null}
            {recordingUri && !recording ? <Text style={styles.hint}>Clip captured.</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.controlRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isLocked ? 'Unlock the lines' : 'Lock the lines'}
                accessibilityState={{ checked: isLocked }}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
                  markInteracted();
                  setIsLocked((value) => !value);
                }}
                style={styles.control}
              >
                <LockIcon color={theme.colors.surface} closed={isLocked} />
                <Text numberOfLines={1} style={styles.controlLabel}>Lock</Text>
              </Pressable>
              <View accessibilityLabel={`Opacity ${Math.round(opacity * 100)} percent`} style={styles.control}>
                <Ionicons name="contrast-outline" size={theme.typography.section.fontSize} color={theme.colors.surface} />
                <Text numberOfLines={1} style={styles.controlLabel}>Opacity</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={recording ? 'Stop recording' : 'Record a short clip'}
                accessibilityState={{ disabled: isSimulator || !cameraReady || capturing || recordRequested && !recording }}
                disabled={isSimulator || !cameraReady || capturing || recordRequested && !recording}
                onPress={() => {
                  markInteracted();
                  toggleRecording();
                }}
                style={[styles.control, recording && styles.controlRecording]}
              >
                <Ionicons
                  name={recording ? 'stop-circle-outline' : 'radio-button-on'}
                  size={theme.typography.section.fontSize}
                  color={recording ? theme.colors.accent : theme.colors.surface}
                />
                <Text numberOfLines={1} style={styles.controlLabel}>{recording ? 'Stop' : 'Record'}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Flip camera"
                accessibilityState={{ disabled: recording || capturing }}
                disabled={recording || capturing}
                onPress={() => {
                  markInteracted();
                  toggleCameraFacing();
                }}
                style={styles.control}
              >
                <Ionicons name="camera-reverse-outline" size={theme.typography.section.fontSize} color={theme.colors.surface} />
                <Text numberOfLines={1} style={styles.controlLabel}>Flip</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={flashMode === 'torch' ? 'Turn flash off' : 'Turn flash on'}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                  markInteracted();
                  setFlashMode((value) => (value === 'torch' ? 'off' : 'torch'));
                }}
                style={[styles.control, flashMode === 'torch' && styles.controlOn]}
              >
                <Ionicons
                  name={flashMode === 'torch' ? 'flashlight' : 'flashlight-outline'}
                  size={theme.typography.section.fontSize}
                  color={flashMode === 'torch' ? theme.colors.proGold : theme.colors.surface}
                />
                <Text numberOfLines={1} style={styles.controlLabel}>Flash</Text>
              </Pressable>
            </View>
            <View style={styles.sliderRow}>
              <Text style={styles.sliderLabel}>Opacity</Text>
              <Slider
                style={styles.slider}
                minimumValue={0.1}
                maximumValue={0.85}
                step={0.01}
                value={opacity}
                onValueChange={(next) => {
                  markInteracted();
                  setOpacity(next);
                }}
                minimumTrackTintColor={theme.colors.accent}
                maximumTrackTintColor={theme.colors.inkSecondary}
                thumbTintColor={theme.colors.surface}
                accessibilityLabel="Line opacity"
              />
              <Text style={styles.percent}>{Math.round(opacity * 100)}%</Text>
            </View>
            <View style={styles.modes}>
              {TRACE_MODES.map((traceMode) => {
                const selected = lineMode === traceMode.id;
                return (
                  <Pressable
                    key={traceMode.id}
                    accessibilityRole="button"
                    accessibilityLabel={traceMode.label}
                    accessibilityState={{ selected }}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined);
                      markInteracted();
                      setLineMode(traceMode.id);
                    }}
                    style={[styles.mode, selected && styles.modeOn]}
                  >
                    <Text style={styles.modeText}>{traceMode.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={!readyToFinish || capturing || celebrating || recording || recordRequested}
              onPress={() => void finish()}
              style={({ pressed }) => [
                styles.finish,
                (!readyToFinish || capturing || celebrating || recording || recordRequested) && styles.disabled,
                pressed && readyToFinish && !capturing && !celebrating && !recording && styles.pressed,
              ]}
            >
              <Text style={styles.finishText}>
                {readyToFinish ? 'Finish Drawing' : 'Starting camera…'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {celebrating ? (
        <View style={styles.celebrateWrap}>
          <View style={styles.celebrateCard}>
            <Text style={styles.celebrateTitle}>{badgeLine}</Text>
            <Text style={styles.celebrateBody}>
              Snap a photo of the drawing on your paper. It goes in My Sketchbook.
            </Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable
              accessibilityRole="button"
              disabled={!readyToFinish || capturing}
              onPress={() => void snapDrawing()}
              style={({ pressed }) => [
                styles.primary,
                (!readyToFinish || capturing) && styles.disabled,
                pressed && readyToFinish && !capturing && styles.pressed,
              ]}
            >
              <Text style={styles.primaryText}>{capturing ? 'Snapping…' : 'Snap your drawing'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setCelebrating(false)} style={styles.link}>
              <Text style={styles.linkText}>Keep drawing</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {exitAsk ? (
        <View style={styles.exitWrap}>
          <View style={styles.exitCard}>
            <Text style={styles.exitTitle}>You haven't finished your drawing yet</Text>
            <Text style={styles.exitBody}>Are you sure you want to exit and lose your current progress?</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Keep Drawing"
              onPress={() => setExitAsk(false)}
              style={({ pressed }) => [styles.exitKeep, pressed && styles.pressed]}
            >
              <Text style={styles.exitKeepText}>Keep Drawing</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Exit"
              onPress={leaveTrace}
              style={({ pressed }) => [styles.exitLeave, pressed && styles.pressed]}
            >
              <Text style={styles.exitLeaveText}>Exit</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  modeSelector: {
    flex: 1,
    paddingHorizontal: theme.spacing.lg,
    justifyContent: 'space-between',
    backgroundColor: theme.colors.inkPrimary,
  },
  selectorBack: {
    alignSelf: 'flex-start',
    minHeight: theme.spacing.xl + theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  selectorBackText: {
    ...theme.typography.body,
    color: theme.colors.surface,
  },
  selectorCopy: {
    gap: theme.spacing.sm,
  },
  selectorTitle: {
    ...theme.typography.display,
    color: theme.colors.surface,
  },
  selectorDescription: {
    ...theme.typography.body,
    color: theme.colors.surfaceMuted,
  },
  modeChoices: {
    gap: theme.spacing.md,
  },
  modeChoice: {
    minHeight: 112,
    padding: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
  },
  modeChoicePressed: {
    opacity: 0.85,
  },
  modeChoiceIcon: {
    width: theme.spacing.xl + theme.spacing.sm,
    height: theme.spacing.xl + theme.spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accentSoft,
  },
  modeChoiceText: {
    flex: 1,
    gap: theme.spacing.xs,
  },
  modeChoiceTitle: {
    ...theme.typography.section,
    color: theme.colors.inkPrimary,
  },
  modeChoiceDescription: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
    textTransform: 'none',
  },
  root: {
    flex: 1,
    backgroundColor: theme.colors.inkPrimary,
  },
  cameraFallback: {
    ...StyleSheet.absoluteFill,
    backgroundColor: theme.colors.inkPrimary,
  },
  simulatorFeed: {
    ...StyleSheet.absoluteFill,
    backgroundColor: theme.colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  simulatorLabel: {
    ...theme.typography.body,
    color: theme.colors.inkPrimary,
  },
  gestureLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 240,
  },
  stencil: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.transparent,
  },
  photoBlend: {
    mixBlendMode: 'multiply',
    backgroundColor: theme.colors.transparent,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: theme.spacing.md,
    right: theme.spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  circle: {
    width: theme.spacing.xl + theme.spacing.md,
    height: theme.spacing.xl + theme.spacing.md,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.hudDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dock: {
    position: 'absolute',
    left: theme.spacing.md,
    right: theme.spacing.md,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.hudDark,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  hint: {
    ...theme.typography.caption,
    color: theme.colors.surface,
  },
  error: {
    ...theme.typography.caption,
    color: theme.colors.accent,
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    gap: theme.spacing.xs,
  },
  control: {
    flex: 1,
    minWidth: 0,
    minHeight: theme.spacing.xl + theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.xs,
    borderRadius: theme.radius.button,
  },
  controlOn: {
    backgroundColor: theme.colors.inkSecondary,
  },
  controlRecording: {
    backgroundColor: theme.colors.surface,
  },
  controlLabel: {
    ...theme.typography.caption,
    color: theme.colors.surface,
    textAlign: 'center',
  },
  modes: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  mode: {
    flex: 1,
    minHeight: theme.spacing.xl + theme.spacing.sm,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: theme.colors.transparent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeOn: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: theme.colors.accent,
  },
  modeText: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  sliderLabel: {
    ...theme.typography.caption,
    color: theme.colors.surfaceMuted,
  },
  slider: {
    flex: 1,
    height: theme.spacing.xl,
  },
  percent: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
    textAlign: 'right',
  },
  finish: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.studioCard,
  },
  finishText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
  celebrateWrap: {
    ...StyleSheet.absoluteFill,
    zIndex: 999,
    elevation: 10,
    justifyContent: 'flex-end',
    padding: theme.spacing.md,
    backgroundColor: theme.colors.hudDark,
  },
  celebrateCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    ...theme.shadows.studioCard,
  },
  celebrateTitle: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  celebrateBody: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  permission: {
    flex: 1,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.spacing.lg,
    gap: theme.spacing.md,
    justifyContent: 'center',
  },
  permissionTitle: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  permissionBody: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  primary: {
    marginTop: theme.spacing.md,
    minHeight: theme.spacing.xl + theme.spacing.md,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadows.studioCard,
  },
  primaryText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
  },
  link: {
    marginTop: theme.spacing.sm,
    minHeight: theme.spacing.xl + theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.accent,
  },
  exitWrap: {
    ...StyleSheet.absoluteFill,
    zIndex: 1000,
    elevation: 12,
    justifyContent: 'center',
    padding: theme.spacing.lg,
    backgroundColor: theme.colors.hudDark,
  },
  exitCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  exitTitle: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  exitBody: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  exitKeep: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exitKeepText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  exitLeave: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exitLeaveText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
  },
});
