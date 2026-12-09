import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { useFocusEffect } from '@react-navigation/native';
import { usePostHog } from 'posthog-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IdeaRoulette } from '../components/IdeaRoulette';
import { ThemeFilterSheet } from '../components/ThemeFilterSheet';
import { theme } from '../constants/theme';
import { rouletteThemes, type RouletteThemeId } from '../data/roulettePrompts';
import type { RevealParams, RootStackParamList } from '../navigation/types';
import {
  getFreeTracesRemaining,
  getTracesCompleted,
  grantPremium,
  isPremium as readLocalPremium,
} from '../storage/preferences';
import { formatDuration, listSketches, persistImportedImage, type SketchRecord } from '../storage/sketchbook';

type Props = NativeStackScreenProps<RootStackParamList, 'Studio'>;

const RECENT_LIMIT = 5;
const MAX_CLIPBOARD_IMAGE_BASE64_LENGTH = Math.ceil((15 * 1024 * 1024 * 4) / 3);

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

function isSafeDataImageUri(uri: string): boolean {
  const match = uri.match(
    /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/i,
  );
  return Boolean(match && match[1].length <= MAX_CLIPBOARD_IMAGE_BASE64_LENGTH);
}

function imageDataUri(data: string): string | null {
  if (isSafeDataImageUri(data)) return data;
  if (
    data.length > MAX_CLIPBOARD_IMAGE_BASE64_LENGTH ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
  ) {
    return null;
  }
  return `data:image/jpeg;base64,${data}`;
}

function isDirectImageUrl(text: string): boolean {
  try {
    const url = new URL(text);
    return (
      url.protocol === 'https:' &&
      /\.(?:jpe?g|png|webp|gif)$/i.test(url.pathname)
    );
  } catch {
    return false;
  }
}

function pastedImageText(text: string): 'image' | 'link' | 'empty' {
  if (isSafeDataImageUri(text) || isDirectImageUrl(text)) return 'image';
  const lower = text.toLowerCase();
  if (
    lower.startsWith('data:image') ||
    lower.startsWith('http') ||
    lower.startsWith('file:') ||
    lower.includes('pin.it') ||
    lower.includes('pinterest.com')
  ) {
    return 'link';
  }
  return 'empty';
}

export function InstantStudioScreen({ navigation }: Props) {
  const posthog = usePostHog();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const compactHeader = windowWidth < theme.spacing.xl * 16;
  const [activeThemeIds, setActiveThemeIds] = useState<RouletteThemeId[]>(['trending', 'anime']);
  const [selection, setSelection] = useState<{ style: string; subject: string } | null>(null);
  const [rouletteRolling, setRouletteRolling] = useState(false);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [referenceNotice, setReferenceNotice] = useState<string | null>(null);
  const [photoAccessNeedsSettings, setPhotoAccessNeedsSettings] = useState(false);
  const [themeSheetVisible, setThemeSheetVisible] = useState(false);
  const [guideVisible, setGuideVisible] = useState(false);
  const [returnedFromPinterest, setReturnedFromPinterest] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [tracesCompleted, setTracesCompleted] = useState(0);
  const [freeTracesRemaining, setFreeTracesRemaining] = useState<number | null>(null);
  const [recentSketches, setRecentSketches] = useState<SketchRecord[]>([]);
  const [recentReady, setRecentReady] = useState(false);
  const [recentFailed, setRecentFailed] = useState(false);
  const imageUriRef = useRef<string | null>(null);
  const freePaywallShownRef = useRef(false);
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
    if (!quiet) setReferenceNotice(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    try {
      let uri: string | null = null;
      let clipboardFailure: string | null = null;
      if (typeof Clipboard.getImageAsync === 'function') {
        try {
          const image = await Clipboard.getImageAsync({ format: 'jpeg' });
          if (image?.data) {
            uri = imageDataUri(image.data);
            if (!uri) clipboardFailure = 'The copied image is too large or is not a supported image.';
          }
        } catch {
          clipboardFailure = 'Clipboard image access is unavailable here.';
        }
      }
      if (!uri && typeof Clipboard.getStringAsync === 'function') {
        try {
          const text = (await Clipboard.getStringAsync()).trim();
          const kind = pastedImageText(text);
          if (kind === 'image') {
            uri = text;
          } else if (kind === 'link') {
            clipboardFailure = 'The clipboard contains a link, not an image. Copy the image itself or import a photo.';
          }
        } catch {
          clipboardFailure = 'Clipboard access is unavailable here.';
        }
      }
      if (!uri) {
        if (!quiet) {
          setReferenceNotice(
            clipboardFailure ??
              'No image data was found in the clipboard. Screenshots are not copied automatically—import a photo or copy an image first.',
          );
        }
        return false;
      }
      const permanentUri = Platform.OS === 'web' ? uri : await persistImportedImage(uri);
      imageUriRef.current = permanentUri;
      setImageUri(permanentUri);
      setReferenceNotice(null);
      return true;
    } catch (error) {
      console.warn('Clipboard image could not be imported.', error);
      if (!quiet) {
        setReferenceNotice('The copied image could not be opened. Import a photo or try copying it again.');
      }
      return false;
    } finally {
      setPasting(false);
    }
  };
  handlePasteRef.current = handlePaste;

  const chooseFromGallery = async (onImported?: (uri: string) => void) => {
    if (importing) return;
    setImporting(true);
    setReferenceNotice(null);
    try {
      if (Platform.OS !== 'web') {
        const current = await ImagePicker.getMediaLibraryPermissionsAsync();
        const next = current.granted ? current : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!next.granted) {
          const settingsRequired = !next.canAskAgain;
          setPhotoAccessNeedsSettings(settingsRequired);
          setReferenceNotice(
            settingsRequired
              ? 'Photo access is restricted. Open Settings to choose a reference, or try again if access changes.'
              : 'Photo access was not granted. You can try importing again whenever you are ready.',
          );
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
        base64: Platform.OS === 'web',
      });
      const asset = result.assets?.[0];
      if (result.canceled || !asset?.uri) {
        setReferenceNotice('No photo was selected. Choose a reference photo or paste an image.');
        return;
      }
      if (Platform.OS === 'web' && !asset.base64 && asset.uri.startsWith('blob:')) {
        setReferenceNotice(
          'This browser could not provide a reusable image. Try another browser or device.',
        );
        return;
      }
      const uri =
        Platform.OS === 'web' && asset.base64
          ? `data:image/jpeg;base64,${asset.base64}`
          : asset.uri;
      const permanentUri = Platform.OS === 'web' ? uri : await persistImportedImage(uri);
      imageUriRef.current = permanentUri;
      setImageUri(permanentUri);
      setPhotoAccessNeedsSettings(false);
      setReferenceNotice(null);
      onImported?.(permanentUri);
    } catch (error) {
      console.warn('Photo import could not be completed.', error);
      setReferenceNotice(
        Platform.OS === 'web'
          ? 'The browser photo picker is unavailable. Try another browser or device.'
          : 'The photo could not be imported. Check photo access and try again.',
      );
    } finally {
      setImporting(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void Promise.all([getFreeTracesRemaining(), getTracesCompleted(), readLocalPremium()])
        .then(([remaining, completed, premium]) => {
          if (!active) return;
          setFreeTracesRemaining(remaining);
          setTracesCompleted(completed);
          setIsPremium(premium);
          if (remaining > 0) freePaywallShownRef.current = false;
          if (remaining === 0 && completed >= 2 && !premium && !freePaywallShownRef.current) {
            freePaywallShownRef.current = true;
            navigation.navigate('TrialInterstitial', {
              title: 'Your free traces are complete',
              prompts: [],
              mode: 'single',
              intent: 'trace',
              hard: true,
            });
          }
        })
        .catch((cause: unknown) => {
          console.warn('Free trace allowance could not be loaded.', cause);
        });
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
    }, [navigation]),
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
    navigation.navigate('TrialInterstitial', {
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
    continueToTrace(targetImageUri);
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
        const [completed, remaining] = await Promise.all([
          getTracesCompleted(),
          getFreeTracesRemaining(),
        ]);
        setTracesCompleted(completed);
        setFreeTracesRemaining(remaining);
        if (remaining === 0) openPaywall(completed, targetImageUri);
        else openCameraGate(targetImageUri);
      })();
      return;
    }
    void (async () => {
      let premium = false;
      let completed = tracesCompleted;
      let remaining = freeTracesRemaining ?? 2;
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
        [completed, remaining] = await Promise.all([
          getTracesCompleted(),
          getFreeTracesRemaining(),
        ]);
        setTracesCompleted(completed);
        setFreeTracesRemaining(remaining);
      } catch {
        // Keep the in-memory count if storage cannot be read.
      }
      if (premium) {
        openCameraGate(targetImageUri);
        return;
      }
      if (remaining === 0) {
        openPaywall(completed, targetImageUri);
        return;
      }
      openCameraGate(targetImageUri);
    })();
  };

  const openPinterest = async () => {
    if (!selection) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    setReturnedFromPinterest(false);
    const query = encodeURIComponent(
      `${selection.style} ${selection.subject} drawing reference`,
    );
    try {
      await WebBrowser.openBrowserAsync(
        `https://www.pinterest.com/search/pins/?q=${query}`,
      );
      setReturnedFromPinterest(true);
    } catch (error) {
      console.warn('Pinterest browser could not be opened.', error);
      setReferenceNotice('Pinterest could not be opened. Please try again.');
    }
  };

  const openProThemePaywall = () => {
    setThemeSheetVisible(false);
    navigation.navigate('TrialInterstitial', {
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
    if (pasting) return;
    const currentUri = imageUriRef.current;
    try {
      if (currentUri) {
        setReturnedFromPinterest(false);
        openTrace(currentUri);
        return;
      }
      const pasted = await handlePasteRef.current();
      const pastedUri = imageUriRef.current;
      if (pasted && pastedUri) {
        setReturnedFromPinterest(false);
        openTrace(pastedUri);
      }
    } finally {
      setPasting(false);
    }
  };

  const clearImage = () => {
    imageUriRef.current = null;
    setImageUri(null);
    setReferenceNotice(null);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={[styles.header, compactHeader && styles.headerCompact]}>
        <Text numberOfLines={1} style={styles.brand}>ArtBlock</Text>
        <View style={[styles.headerActions, compactHeader && styles.headerActionsCompact]}>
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
            accessibilityLabel="How it works"
            onPress={() => setGuideVisible(true)}
            style={styles.guideButton}
          >
            <Ionicons
              name="help-circle-outline"
              size={theme.typography.body.fontSize}
              color={theme.colors.inkSecondary}
            />
            {compactHeader ? null : <Text style={styles.guideButtonText}>Guide</Text>}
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

      {!isPremium && freeTracesRemaining !== null ? (
        <View style={styles.allowancePill} accessibilityRole="text">
          <Ionicons
            name="pencil-outline"
            size={theme.typography.caption.fontSize}
            color={theme.colors.inkSecondary}
          />
          <Text style={styles.allowanceText}>
            {freeTracesRemaining === 1
              ? '1 free trace left'
              : freeTracesRemaining === 0
                ? 'No free traces left'
                : `${freeTracesRemaining} free traces left`}
          </Text>
        </View>
      ) : null}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <IdeaRoulette
          activeThemes={activeThemes}
          onSelectionChange={handleSelectionChange}
          onRollingChange={setRouletteRolling}
        />

        <View style={styles.referenceActions}>
          <Text style={styles.referenceLabel}>REFERENCE</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={imageUri ? 'Start Camera Trace' : 'Find Reference on Pinterest'}
            accessibilityState={{ disabled: !imageUri && (!selection || rouletteRolling) }}
            disabled={!imageUri && (!selection || rouletteRolling)}
            onPress={() => (imageUri ? openTrace() : void openPinterest())}
            style={[styles.primary, !imageUri && (!selection || rouletteRolling) && styles.primaryDisabled]}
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
          <View style={styles.referenceTools}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Import from Photos"
              accessibilityState={{ disabled: importing }}
              disabled={importing}
              onPress={() => void chooseFromGallery()}
              style={[styles.secondaryAction, styles.referenceTool, importing && styles.actionDisabled]}
            >
              <Ionicons
                name="image-outline"
                size={theme.typography.body.fontSize}
                color={theme.colors.inkPrimary}
              />
              <Text numberOfLines={1} style={[styles.secondaryActionText, styles.referenceToolText]}>
                {importing ? 'Opening Photos…' : 'Import from Photos'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Paste & Trace"
              accessibilityState={{ disabled: pasting }}
              disabled={pasting}
              onPress={() => void pasteAndTrace()}
              style={[
                styles.secondaryAction,
                styles.referenceTool,
                returnedFromPinterest && styles.pasteBanner,
              ]}
            >
              <Ionicons
                name="clipboard-outline"
                size={theme.typography.body.fontSize}
                color={returnedFromPinterest ? theme.colors.accent : theme.colors.inkPrimary}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.secondaryActionText,
                  styles.referenceToolText,
                  returnedFromPinterest && styles.pasteBannerText,
                ]}
              >
                {pasting ? 'Getting reference…' : 'Paste & Trace'}
              </Text>
            </TouchableOpacity>
          </View>
          {referenceNotice ? (
            <View style={styles.noticeCard} accessibilityLiveRegion="polite">
              <Text style={styles.noticeText}>{referenceNotice}</Text>
              <View style={styles.noticeActions}>
                {photoAccessNeedsSettings ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Open Settings"
                    onPress={() => {
                      void Linking.openSettings().catch((error: unknown) => {
                        console.warn('Device settings could not be opened.', error);
                        setReferenceNotice(
                          'Device settings could not be opened. Update photo access in your device settings.',
                        );
                      });
                    }}
                    style={styles.noticeAction}
                  >
                    <Text style={styles.noticeActionText}>Open Settings</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss message"
                  onPress={() => setReferenceNotice(null)}
                  style={styles.dismissNotice}
                >
                  <Ionicons
                    name="close-outline"
                    size={theme.typography.body.fontSize}
                    color={theme.colors.inkSecondary}
                  />
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {imageUri ? (
            <View style={styles.referencePreview}>
              <Image
                accessibilityIgnoresInvertColors
                source={{ uri: imageUri }}
                style={styles.art}
                resizeMode="contain"
              />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Remove reference image"
                onPress={clearImage}
                style={styles.removeReference}
              >
                <Text style={styles.removeReferenceText}>Remove reference</Text>
              </TouchableOpacity>
            </View>
          ) : null}

        </View>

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
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recentRow}>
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
      <ThemeFilterSheet
        visible={themeSheetVisible}
        activeThemeIds={activeThemeIds}
        isPremium={isPremium}
        onDismiss={() => setThemeSheetVisible(false)}
        onToggle={toggleTheme}
        onProThemePress={openProThemePaywall}
      />
      <Modal
        visible={guideVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setGuideVisible(false)}
      >
        <View style={styles.guideBackdrop}>
          <View style={styles.guideCard}>
            <Text style={styles.guideTitle}>How it works</Text>
            <View style={styles.guideSteps}>
              <Text style={styles.guideStep}>
                <Text style={styles.guideNumber}>1. </Text>
                Roll or tap a card for a style and subject.
              </Text>
              <Text style={styles.guideStep}>
                <Text style={styles.guideNumber}>2. </Text>
                Find a reference on Pinterest or choose one from Photos, then save or screenshot it.
              </Text>
              <Text style={styles.guideStep}>
                <Text style={styles.guideNumber}>3. </Text>
                Import or paste the image and trace in Camera or Screen Lightbox mode.
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => setGuideVisible(false)}
              style={({ pressed }) => [styles.guideDone, pressed && styles.guideDonePressed]}
            >
              <Text style={styles.guideDoneText}>Got it</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.sm,
  },
  allowancePill: {
    alignSelf: 'flex-start',
    minHeight: theme.spacing.xl,
    marginBottom: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
  },
  allowanceText: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
    textTransform: 'none',
  },
  headerCompact: {
    flexWrap: 'wrap',
    rowGap: theme.spacing.xs,
  },
  brand: {
    ...theme.typography.display,
    color: theme.colors.inkPrimary,
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    flexShrink: 0,
  },
  headerActionsCompact: {
    width: '100%',
    justifyContent: 'flex-end',
  },
  guideButton: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    paddingHorizontal: theme.spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  guideButtonText: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
  },
  headerButton: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    paddingHorizontal: theme.spacing.sm,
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
    width: theme.spacing.xl + theme.spacing.sm,
    height: theme.spacing.xl + theme.spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    height: theme.spacing.xl * 2 + theme.spacing.xs / 2,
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
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
  },
  secondaryAction: {
    height: theme.spacing.xl * 2 + theme.spacing.xs / 2,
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
  actionDisabled: {
    opacity: 0.6,
  },
  referenceActions: {
    gap: theme.spacing.sm,
  },
  referenceTools: {
    flexDirection: 'row',
    gap: theme.spacing.sm + theme.spacing.xs / 2,
  },
  referenceTool: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: theme.spacing.xs,
    gap: theme.spacing.xs,
  },
  referenceToolText: {
    fontSize: theme.typography.body.fontSize - theme.spacing.xs / 2,
  },
  noticeCard: {
    gap: theme.spacing.sm,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surface,
  },
  noticeText: {
    ...theme.typography.body,
    color: theme.colors.inkPrimary,
  },
  noticeActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  noticeAction: {
    minHeight: theme.spacing.xl + theme.spacing.xs,
    justifyContent: 'center',
  },
  noticeActionText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.accent,
  },
  dismissNotice: {
    minWidth: theme.spacing.xl,
    minHeight: theme.spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 'auto',
  },
  guideBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
    backgroundColor: theme.colors.hudDark,
  },
  guideCard: {
    maxWidth: 440,
    alignSelf: 'center',
    gap: theme.spacing.lg,
    padding: theme.spacing.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
  },
  guideTitle: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  guideSteps: {
    gap: theme.spacing.md,
  },
  guideStep: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  guideNumber: {
    ...theme.typography.bodyStrong,
    color: theme.colors.accent,
  },
  guideDone: {
    minHeight: theme.spacing.xl * 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
  },
  guideDonePressed: {
    opacity: 0.8,
  },
  guideDoneText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  referenceLabel: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
  },
  referencePreview: {
    minHeight: theme.spacing.xl * 8,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  art: {
    width: '100%',
    height: theme.spacing.xl * 14,
    minHeight: theme.spacing.xl * 8,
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
    marginTop: theme.spacing.xl,
    paddingTop: theme.spacing.md,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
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
    width: theme.spacing.xl * 4 + theme.spacing.md,
  },
  recentThumb: {
    width: theme.spacing.xl * 4 + theme.spacing.md,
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
});
