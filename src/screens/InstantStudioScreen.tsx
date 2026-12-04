import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { useFocusEffect } from '@react-navigation/native';
import { usePostHog } from 'posthog-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Image, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IdeaRoulette } from '../components/IdeaRoulette';
import { ThemeFilterSheet } from '../components/ThemeFilterSheet';
import { theme } from '../constants/theme';
import { rouletteThemes, type RouletteThemeId } from '../data/roulettePrompts';
import type { RevealParams, RootStackParamList } from '../navigation/types';
import { isPreviewDevice } from '../runtime/previewDevice';
import { getTracesCompleted, grantPremium, isPremium as readLocalPremium } from '../storage/preferences';
import { formatDuration, listSketches, persistImportedImage, type SketchRecord } from '../storage/sketchbook';

type CameraPermissionApi = {
  getPermissionsAsync?: () => Promise<{ granted: boolean }>;
  getCameraPermissionsAsync?: () => Promise<{ granted: boolean }>;
  requestPermissionsAsync?: () => Promise<{ granted: boolean }>;
  requestCameraPermissionsAsync?: () => Promise<{ granted: boolean }>;
};

type Props = NativeStackScreenProps<RootStackParamList, 'Studio'>;

const RECENT_LIMIT = 5;

function formatSketchDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function mostRecentSketches(sketches: SketchRecord[]): SketchRecord[] {
  return [...sketches]
    .sort((a, b) => {
      const aTime = Date.parse(a.timestamp);
      const bTime = Date.parse(b.timestamp);
      return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
    })
    .slice(0, RECENT_LIMIT);
}

function revealParamsForSketch(sketch: SketchRecord): RevealParams {
  return {
    title: sketch.title,
    id: sketch.id,
    photoUri: sketch.photoUri,
    referenceUri: sketch.referenceUri,
    duration: sketch.duration,
    timestamp: sketch.timestamp,
    seconds: sketch.duration,
  };
}

function RecentSketchCard({ sketch, onPress }: { sketch: SketchRecord; onPress: () => void }) {
  const [failed, setFailed] = useState(false);
  const when = formatSketchDate(sketch.timestamp);
  const duration = formatDuration(sketch.duration);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${sketch.title}, ${when}, ${duration}`}
      onPress={onPress}
      style={styles.recentCard}
    >
      {failed ? (
        <View style={styles.recentThumb}>
          <Text style={styles.recentMissing}>Photo unavailable</Text>
        </View>
      ) : (
        <Image
          accessibilityIgnoresInvertColors
          source={{ uri: sketch.photoUri }}
          style={styles.recentThumb}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      )}
      {when ? (
        <Text style={styles.recentDate} numberOfLines={1}>
          {when}
        </Text>
      ) : null}
      <Text style={styles.recentDuration} numberOfLines={1}>
        {duration}
      </Text>
    </TouchableOpacity>
  );
}

async function loadCameraPermissions(): Promise<CameraPermissionApi> {
  const camera = await import('expo-camera');
  return camera.Camera as CameraPermissionApi;
}

function alertNoImage() {
  try {
    Alert.alert("No image found. Tap 'Import from Photos' to choose a reference.");
  } catch {
    // Web builds where Alert is a no-op must not redbox.
  }
}

function alertInvalidLink() {
  try {
    Alert.alert('Invalid Image', 'You pasted a web link. Please copy the actual image and try again.');
  } catch {
    // Web builds where Alert is a no-op must not redbox.
  }
}

function imageDataUri(data: string): string {
  if (data.startsWith('data:image')) return data;
  return `data:image/jpeg;base64,${data}`;
}

function isDirectImageUrl(text: string): boolean {
  if (!text.toLowerCase().startsWith('http')) return false;
  const path = text.split('?')[0].split('#')[0].toLowerCase();
  return path.endsWith('.jpg') || path.endsWith('.png') || path.endsWith('.jpeg') || path.endsWith('.webp');
}

function pastedImageText(text: string): 'image' | 'link' | 'empty' {
  if (text.startsWith('data:image') || text.startsWith('file://') || isDirectImageUrl(text)) return 'image';
  const lower = text.toLowerCase();
  if (lower.startsWith('http') || lower.includes('pin.it') || lower.includes('pinterest.com')) return 'link';
  return 'empty';
}

export function InstantStudioScreen({ navigation }: Props) {
  const posthog = usePostHog();
  const insets = useSafeAreaInsets();
  const [activeThemeIds, setActiveThemeIds] = useState<RouletteThemeId[]>(['trending', 'anime']);
  const [selection, setSelection] = useState<{ style: string; subject: string } | null>(null);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [cameraSlip, setCameraSlip] = useState(false);
  const [themeSheetVisible, setThemeSheetVisible] = useState(false);
  const [showPasteBanner, setShowPasteBanner] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [tracesCompleted, setTracesCompleted] = useState(0);
  const [recentSketches, setRecentSketches] = useState<SketchRecord[]>([]);
  const [recentReady, setRecentReady] = useState(false);
  const [recentFailed, setRecentFailed] = useState(false);
  const imageUriRef = useRef<string | null>(null);
  const handlePasteRef = useRef<(quiet?: boolean) => Promise<boolean>>(async () => false);
  const activeThemes = useMemo(
    () => rouletteThemes.filter((promptTheme) => activeThemeIds.includes(promptTheme.id)),
    [activeThemeIds],
  );
  const prompt = selection ? `${selection.style} ${selection.subject}` : 'Drawing reference';

  const handleSelectionChange = useCallback((nextSelection: { style: string; subject: string } | null) => {
    setSelection(nextSelection);
  }, []);

  const handlePaste = async (quiet = false) => {
    if (pasting) return false;
    setPasting(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    try {
      let uri: string | null = null;
      if (typeof Clipboard.getImageAsync === 'function') {
        try {
          const image = await Clipboard.getImageAsync({ format: 'jpeg' });
          if (image?.data) uri = imageDataUri(image.data);
        } catch {
          uri = null;
        }
      }
      if (!uri && typeof Clipboard.getStringAsync === 'function') {
        try {
          const text = (await Clipboard.getStringAsync()).trim();
          const kind = pastedImageText(text);
          if (kind === 'image') {
            uri = text;
          } else if (kind === 'link') {
            imageUriRef.current = null;
            setImageUri(null);
            if (!quiet) alertInvalidLink();
            return false;
          }
        } catch {
          uri = null;
        }
      }
      if (!uri) {
        if (!quiet) alertNoImage();
        return false;
      }
      const permanentUri = Platform.OS === 'web' ? uri : await persistImportedImage(uri);
      imageUriRef.current = permanentUri;
      setImageUri(permanentUri);
      return true;
    } catch {
      if (!quiet) alertNoImage();
      return false;
    } finally {
      setPasting(false);
    }
  };
  handlePasteRef.current = handlePaste;

  const chooseFromGallery = async (onImported?: (uri: string) => void) => {
    try {
      if (Platform.OS !== 'web') {
        const current = await ImagePicker.getMediaLibraryPermissionsAsync();
        const next = current.granted ? current : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!next.granted) {
          Alert.alert('Photo access needed', 'Allow photo access to import a reference image.');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 1,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      const uri = result.assets[0].uri;
      const permanentUri = Platform.OS === 'web' ? uri : await persistImportedImage(uri);
      imageUriRef.current = permanentUri;
      setImageUri(permanentUri);
      onImported?.(permanentUri);
    } catch (error) {
      console.warn('Photo import could not be completed.', error);
      Alert.alert('Could not import photo', 'Please try again.');
    }
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      listSketches()
        .then((next) => {
          if (!active) return;
          setRecentSketches(mostRecentSketches(next));
          setRecentFailed(false);
        })
        .catch(() => {
          if (!active) return;
          setRecentFailed(true);
        })
        .finally(() => {
          if (active) setRecentReady(true);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let premium = false;
      try {
        const [stored, used] = await Promise.all([readLocalPremium(), getTracesCompleted()]);
        premium = stored;
        if (!cancelled) {
          setIsPremium(stored);
          setTracesCompleted(used);
        }
      } catch {
        // The button stays on the in-memory defaults if storage cannot be read.
      }
      if (premium || Platform.OS === 'web' || cancelled) return;
      try {
        const purchases = await import('react-native-purchases');
        const configured = await purchases.default.isConfigured();
        if (!configured || cancelled) return;
        const info = await purchases.default.getCustomerInfo();
        if (cancelled || !info.entitlements.active.pro) return;
        await grantPremium();
        if (!cancelled) setIsPremium(true);
      } catch {
        // A failed customer check keeps the local flag.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' || imageUriRef.current) return;
      void (async () => {
        try {
          if (typeof Clipboard.hasImageAsync !== 'function' || typeof Clipboard.getImageAsync !== 'function') return;
          const hasImage = await Clipboard.hasImageAsync();
          if (!hasImage || imageUriRef.current) return;
          await handlePasteRef.current(true);
        } catch {
          // Web builds without clipboard image APIs leave paste available from the banner.
        }
      })();
    });
    return () => subscription.remove();
  }, []);

  const traceParams = (targetImageUri = imageUriRef.current ?? imageUri ?? '') => ({
    title: prompt,
    prompts: [prompt],
    mode: 'single' as const,
    imageUri: targetImageUri,
  });

  const openPaywall = (
    completed = tracesCompleted,
    targetImageUri = imageUriRef.current ?? imageUri ?? '',
  ) => {
    if (!targetImageUri) return;
    navigation.navigate('Paywall', {
      ...traceParams(targetImageUri),
      intent: 'trace',
      hard: completed >= 2,
    });
  };

  const continueToTrace = (targetImageUri = imageUriRef.current ?? imageUri ?? '') => {
    if (!targetImageUri) return;
    navigation.navigate('Trace', traceParams(targetImageUri));
    try {
      posthog.capture('trace_started', { prompt_text: prompt });
    } catch {
      // A placeholder key must not take the screen down.
    }
  };

  const openCameraGate = (targetImageUri = imageUriRef.current ?? imageUri ?? '') => {
    if (Platform.OS === 'web' || isPreviewDevice()) {
      setCameraSlip(true);
      return;
    }
    void (async () => {
      try {
        const cameraApi = await loadCameraPermissions();
        const readPermission = cameraApi.getPermissionsAsync ?? cameraApi.getCameraPermissionsAsync;
        const status = readPermission ? await readPermission() : { granted: false };
        if (status.granted) {
          continueToTrace(targetImageUri);
          return;
        }
      } catch {
        // Show the slip when the permission read cannot run.
      }
      setCameraSlip(true);
    })();
  };

  const openTrace = (targetImageUri = imageUriRef.current ?? imageUri ?? '') => {
    if (!targetImageUri) return;
    try {
      posthog.capture('trace_attempted', { is_premium: isPremium });
    } catch {
      // A placeholder key must not take the screen down.
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    if (isPremium) {
      openCameraGate(targetImageUri);
      return;
    }
    if (Platform.OS === 'web') {
      void (async () => {
        const completed = await getTracesCompleted();
        setTracesCompleted(completed);
        if (completed >= 2) openPaywall(completed, targetImageUri);
        else openCameraGate(targetImageUri);
      })();
      return;
    }
    void (async () => {
      let premium = false;
      let completed = tracesCompleted;
      try {
        const purchases = await import('react-native-purchases');
        const configured = await purchases.default.isConfigured();
        if (!configured) throw new Error('Purchases is not configured');
        const info = await purchases.default.getCustomerInfo();
        if (info.entitlements.active.pro) {
          await grantPremium();
          setIsPremium(true);
          premium = true;
        }
      } catch {
        premium = isPremium;
      }
      try {
        completed = await getTracesCompleted();
        setTracesCompleted(completed);
      } catch {
        // Keep the in-memory count if storage cannot be read.
      }
      if (premium) {
        openCameraGate(targetImageUri);
        return;
      }
      if (completed >= 2) {
        openPaywall(completed, targetImageUri);
        return;
      }
      openCameraGate(targetImageUri);
    })();
  };

  const openPinterest = async () => {
    if (!selection) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    setShowPasteBanner(false);
    const query = encodeURIComponent(
      `${selection.style} ${selection.subject} drawing reference`,
    );
    try {
      await WebBrowser.openBrowserAsync(
        `https://www.pinterest.com/search/pins/?q=${query}`,
      );
      setShowPasteBanner(true);
    } catch (error) {
      console.warn('Pinterest browser could not be opened.', error);
      Alert.alert('Could not open Pinterest', 'Please try again.');
    }
  };

  const openProThemePaywall = () => {
    setThemeSheetVisible(false);
    navigation.navigate('Paywall', {
      title: 'ArtBlock Pro',
      prompts: [],
      mode: 'single',
    });
  };

  const toggleTheme = (promptTheme: (typeof rouletteThemes)[number]) => {
    setActiveThemeIds((current) =>
      current.includes(promptTheme.id)
        ? current.filter((themeId) => themeId !== promptTheme.id)
        : [...current, promptTheme.id],
    );
  };

  const pasteAndTrace = async () => {
    const currentUri = imageUriRef.current;
    if (currentUri) {
      setShowPasteBanner(false);
      openTrace(currentUri);
      return;
    }
    const pasted = await handlePasteRef.current(true);
    const pastedUri = imageUriRef.current;
    if (pasted && pastedUri) {
      setShowPasteBanner(false);
      openTrace(pastedUri);
      return;
    }
    await chooseFromGallery((uri) => {
      setShowPasteBanner(false);
      openTrace(uri);
    });
  };

  const acceptCamera = async () => {
    if (Platform.OS === 'web' || isPreviewDevice()) {
      setCameraSlip(false);
      continueToTrace();
      return;
    }
    try {
      const cameraApi = await loadCameraPermissions();
      const requestPermission = cameraApi.requestPermissionsAsync ?? cameraApi.requestCameraPermissionsAsync;
      const status = requestPermission ? await requestPermission() : { granted: false };
      if (!status.granted) {
        setCameraSlip(false);
        return;
      }
    } catch {
      setCameraSlip(false);
      return;
    }
    setCameraSlip(false);
    continueToTrace();
  };

  const clearImage = () => {
    imageUriRef.current = null;
    setImageUri(null);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {cameraSlip ? (
        <TouchableOpacity
          accessibilityLabel="Close camera prompt"
          activeOpacity={1}
          onPress={() => setCameraSlip(false)}
          style={styles.slipLayer}
        >
          <TouchableOpacity activeOpacity={1} onPress={() => undefined} style={styles.slipCard}>
            <Text style={styles.slipText}>
              We need your camera to project lines onto your paper. We never record you.
            </Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Accept" onPress={() => void acceptCamera()} style={styles.primary}>
              <Text style={styles.primaryText}>Accept</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      ) : (
        <>
          <View style={styles.header}>
            <Text style={styles.brand}>ArtBlock</Text>
            <View style={styles.headerActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Themes"
                onPress={() => setThemeSheetVisible(true)}
                style={styles.headerButton}
              >
                <Ionicons
                  name="options-outline"
                  size={theme.typography.body.fontSize}
                  color={theme.colors.inkPrimary}
                />
                <Text style={styles.headerButtonText}>Themes</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Settings"
                onPress={() => navigation.navigate('Settings')}
                style={styles.settingsButton}
              >
                <Ionicons
                  name="settings-outline"
                  size={theme.typography.section.fontSize}
                  color={theme.colors.inkPrimary}
                />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <IdeaRoulette
              activeThemes={activeThemes}
              onSelectionChange={handleSelectionChange}
            />
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={imageUri ? 'Start Camera Trace' : 'Find Reference on Pinterest'}
              accessibilityState={{ disabled: !imageUri && !selection }}
              disabled={!imageUri && !selection}
              onPress={() => (imageUri ? openTrace() : void openPinterest())}
              style={[styles.primary, !imageUri && !selection && styles.primaryDisabled]}
            >
              <Ionicons
                name={imageUri ? 'scan-outline' : 'search-outline'}
                size={theme.typography.body.fontSize}
                color={theme.colors.surface}
              />
              <Text style={styles.primaryText}>
                {imageUri ? 'Start Camera Trace' : 'Find Reference on Pinterest'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Import from Photos"
              onPress={() => void chooseFromGallery()}
              style={styles.secondaryAction}
            >
              <Ionicons
                name="image-outline"
                size={theme.typography.body.fontSize}
                color={theme.colors.inkPrimary}
              />
              <Text style={styles.secondaryActionText}>Import from Photos</Text>
            </TouchableOpacity>

            <View
              accessibilityLabel={imageUri ? prompt : 'Waiting for reference art...'}
              style={[
                styles.canvas,
                imageUri ? styles.canvasImage : recentSketches.length > 0 ? styles.canvasWithRecent : styles.canvasEmpty,
              ]}
            >
              {imageUri ? (
                <Image accessibilityIgnoresInvertColors source={{ uri: imageUri }} style={styles.art} resizeMode="contain" />
              ) : (
                <View style={[styles.empty, recentSketches.length > 0 && styles.emptyWithRecent]}>
                  <Ionicons
                    name="image-outline"
                    size={theme.typography.display.fontSize}
                    color={theme.colors.inkSecondary}
                  />
                  <Text style={styles.emptyText}>Your reference preview will appear here.</Text>
                </View>
              )}
            </View>
            {imageUri ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Remove reference image"
                onPress={clearImage}
                style={styles.removeReference}
              >
                <Text style={styles.removeReferenceText}>Remove reference</Text>
              </TouchableOpacity>
            ) : null}

            <View style={styles.recent}>
              <View style={styles.recentHeader}>
                <Text style={styles.recentTitle}>Recent Sketches</Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="See all sketches"
                  onPress={() => navigation.navigate('Sketchbook')}
                >
                  <Text style={styles.seeAll}>See All &gt;</Text>
                </TouchableOpacity>
              </View>
              {recentReady && !recentFailed && recentSketches.length === 0 ? (
                <Text style={styles.recentEmpty}>Your completed sketches will appear here.</Text>
              ) : null}
              {recentSketches.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.recentRow}
                >
                  {recentSketches.map((sketch) => (
                    <RecentSketchCard
                      key={sketch.id}
                      sketch={sketch}
                      onPress={() => navigation.navigate('Reveal', revealParamsForSketch(sketch))}
                    />
                  ))}
                </ScrollView>
              ) : null}
            </View>
          </ScrollView>
          {showPasteBanner ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Paste and Trace"
              accessibilityState={{ disabled: pasting }}
              disabled={pasting}
              onPress={() => void pasteAndTrace()}
              style={styles.pasteBanner}
            >
              <Ionicons
                name="clipboard-outline"
                size={theme.typography.body.fontSize}
                color={theme.colors.accent}
              />
              <Text style={styles.pasteBannerText}>
                {pasting ? 'Getting reference…' : 'Paste & Trace'}
              </Text>
              <Ionicons
                name="arrow-forward"
                size={theme.typography.body.fontSize}
                color={theme.colors.accent}
              />
            </TouchableOpacity>
          ) : null}
        </>
      )}
      <ThemeFilterSheet
        visible={themeSheetVisible}
        activeThemeIds={activeThemeIds}
        isPremium={isPremium}
        onDismiss={() => setThemeSheetVisible(false)}
        onToggle={toggleTheme}
        onProThemePress={openProThemePaywall}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.spacing.lg,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: theme.spacing.xl,
    paddingBottom: theme.spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.xl,
  },
  brand: {
    ...theme.typography.display,
    color: theme.colors.inkPrimary,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  headerButton: {
    minHeight: 40,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
  },
  headerButtonText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  settingsButton: {
    width: theme.spacing.xl,
    height: theme.spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    minHeight: 56,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
  },
  primaryDisabled: {
    backgroundColor: theme.colors.inkSecondary,
  },
  primaryText: {
    ...theme.typography.section,
    color: theme.colors.surface,
  },
  secondaryAction: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surface,
  },
  secondaryActionText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  canvas: {
    width: '100%',
    alignSelf: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
    ...theme.shadows.studioCard,
  },
  canvasImage: {
    height: 340,
  },
  canvasEmpty: {
    minHeight: 180,
  },
  canvasWithRecent: {
    minHeight: 180,
  },
  empty: {
    flex: 1,
    minHeight: 180,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderStyle: 'dashed',
    borderRadius: theme.radius.card,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.md,
  },
  emptyWithRecent: {
    minHeight: 180,
  },
  emptyText: {
    marginTop: theme.spacing.sm,
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
    textAlign: 'center',
  },
  art: {
    width: '100%',
    height: '100%',
  },
  removeReference: {
    alignSelf: 'flex-end',
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
  },
  removeReferenceText: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
  },
  pasteBanner: {
    minHeight: 48,
    marginTop: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: theme.colors.accent,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accentSoft,
  },
  pasteBannerText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.accent,
  },
  recent: {
    flexShrink: 0,
    gap: theme.spacing.md,
  },
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recentTitle: {
    ...theme.typography.section,
    color: theme.colors.inkPrimary,
  },
  seeAll: {
    ...theme.typography.bodyStrong,
    color: theme.colors.accent,
  },
  recentEmpty: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  recentRow: {
    gap: theme.spacing.md,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xs,
  },
  recentCard: {
    width: 108,
  },
  recentThumb: {
    width: 108,
    aspectRatio: 3 / 4,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentMissing: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
    textAlign: 'center',
    paddingHorizontal: theme.spacing.sm,
  },
  recentDate: {
    marginTop: theme.spacing.sm,
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
  },
  recentDuration: {
    marginTop: theme.spacing.xs,
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
  },
  slipLayer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slipCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    padding: theme.spacing.xl,
    gap: theme.spacing.lg,
    ...theme.shadows.studioCard,
  },
  slipText: {
    ...theme.typography.body,
    color: theme.colors.inkPrimary,
  },
});
