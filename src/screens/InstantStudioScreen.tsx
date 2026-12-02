import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from '@react-navigation/native';
import { usePostHog } from 'posthog-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { RevealParams, RootStackParamList } from '../navigation/types';
import { isPreviewDevice } from '../runtime/previewDevice';
import { getTracesCompleted, grantPremium, isPremium as readLocalPremium } from '../storage/preferences';
import { formatDuration, listSketches, persistImportedImage, type SketchRecord } from '../storage/sketchbook';
import { colors, fonts, layout } from '../theme/colors';

const paper = '#F8F9FD';
const hero = '#FF2D55';
const ink = '#111118';
const muted = '#8E8E93';
const card = '#FFFFFF';
const inactive = '#E5E5EA';
const secondary = '#F2F3F8';

const premiumShadow = {
  shadowColor: '#000000',
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.05,
  shadowRadius: 12,
  elevation: 3,
} as const;

type DrawingIdea = {
  title: string;
  category?: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard';
};

const EXISTING_IDEAS: DrawingIdea[] = [
  { title: 'Aesthetic anime eye sketch' },
  { title: 'Y2K tattoo stencil' },
  { title: 'Simple Marvel character drawing' },
  { title: 'Minimalist butterfly line art' },
  { title: 'Coquette bow doodle' },
  { title: 'Dark grunge skull sketch' },
];

const VIRAL_DRAWING_IDEAS: DrawingIdea[] = [
  { title: 'Flowing twin koi fish', category: 'sea creatures', difficulty: 'Medium' },
  { title: 'Great white shark sketch', category: 'sea creatures', difficulty: 'Medium' },
  { title: 'Sea turtle shell outline', category: 'sea creatures', difficulty: 'Easy' },
  { title: 'Deep sea jellyfish tentacles', category: 'sea creatures', difficulty: 'Easy' },
  { title: 'Interlocking hands study', category: 'hands', difficulty: 'Hard' },
  { title: 'Reaching fingertips perspective', category: 'hands', difficulty: 'Hard' },
  { title: 'Hand holding acoustic guitar fret', category: 'hands', difficulty: 'Medium' },
  { title: 'Minimalist pinky promise gesture', category: 'hands', difficulty: 'Easy' },
  { title: 'Tangled wired earphones', category: 'randoms', difficulty: 'Easy' },
  { title: 'Retro click-wheel MP3 player', category: 'randoms', difficulty: 'Easy' },
  { title: 'Piano keys lace edge border', category: 'randoms', difficulty: 'Medium' },
  { title: 'Starfish & doodle sparkles', category: 'randoms', difficulty: 'Easy' },
  { title: 'Cherry blossom branch cascade', category: 'flowers', difficulty: 'Medium' },
  { title: 'Detailed tiger lily stem', category: 'flowers', difficulty: 'Medium' },
  { title: 'Wildflower outline cluster', category: 'flowers', difficulty: 'Easy' },
  { title: 'Doodle vine with ladybug', category: 'nature', difficulty: 'Easy' },
  { title: 'Steaming vintage teacup', category: 'classic', difficulty: 'Easy' },
  { title: 'Antique phonograph horn', category: 'classic', difficulty: 'Medium' },
  { title: 'Fairytale mushroom cottage', category: 'classic', difficulty: 'Easy' },
  { title: 'Dragonfly with cosmic stardust', category: 'nature', difficulty: 'Easy' },
  { title: 'Anime hypnotic spiral iris', category: 'eyes', difficulty: 'Medium' },
  { title: 'Soft eyelash pencil study', category: 'eyes', difficulty: 'Medium' },
  { title: 'Dramatic shaded gaze', category: 'eyes', difficulty: 'Hard' },
  { title: 'Fox listening to tiny bird', category: 'animals', difficulty: 'Medium' },
  { title: 'Playful puppy head tilt', category: 'animals', difficulty: 'Easy' },
  { title: 'Stretching kitten yawn', category: 'animals', difficulty: 'Medium' },
  { title: 'Graceful origami-style swan', category: 'animals', difficulty: 'Easy' },
];

const EXISTING_TITLES = new Set(EXISTING_IDEAS.map((idea) => idea.title));

const PROMPTS: DrawingIdea[] = [
  ...EXISTING_IDEAS,
  ...VIRAL_DRAWING_IDEAS.filter((idea) => !EXISTING_TITLES.has(idea.title)),
];

function titleCaseCategory(category: string): string {
  return category.charAt(0).toUpperCase() + category.slice(1);
}

function ideaRibbonTitle(idea: DrawingIdea): string {
  if (!idea.category) return idea.title;
  return `${titleCaseCategory(idea.category)}: ${idea.title}`;
}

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

function differentPrompt(current: number) {
  const next = Math.floor(Math.random() * (PROMPTS.length - 1));
  return next >= current ? next + 1 : next;
}

function alertNoImage() {
  try {
    Alert.alert("No image found. If you took a screenshot, tap 'Choose from Gallery'.");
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

function TactileCard({
  children,
  style,
  onPress,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  style?: object;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View entering={FadeInUp.delay(45).duration(320)} style={animatedStyle}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPressIn={() => {
          scale.value = withSpring(0.97, { damping: 15, stiffness: 300 });
        }}
        onPressOut={() => {
          scale.value = withSpring(1, { damping: 15, stiffness: 300 });
        }}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          onPress();
        }}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

export function InstantStudioScreen({ navigation }: Props) {
  const posthog = usePostHog();
  const insets = useSafeAreaInsets();
  const [promptIndex, setPromptIndex] = useState(() => Math.floor(Math.random() * PROMPTS.length));
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [cameraSlip, setCameraSlip] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [tracesCompleted, setTracesCompleted] = useState(0);
  const [recentSketches, setRecentSketches] = useState<SketchRecord[]>([]);
  const [recentReady, setRecentReady] = useState(false);
  const [recentFailed, setRecentFailed] = useState(false);
  const [letteringOpen, setLetteringOpen] = useState(false);
  const [letteringText, setLetteringText] = useState('');
  const [letteringFont, setLetteringFont] = useState<'jakarta' | 'inter' | 'serif' | 'rounded'>('jakarta');
  const imageUriRef = useRef<string | null>(null);
  const handlePasteRef = useRef<(quiet?: boolean) => Promise<void>>(async () => undefined);
  const idea = PROMPTS[promptIndex] ?? PROMPTS[0];
  const prompt = idea.title;

  const reroll = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    setPromptIndex((current) => differentPrompt(current));
  };

  const searchPinterest = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    const query = encodeURIComponent(prompt);
    const appUrl = 'pinterest://search/?q=' + query;
    const webUrl = 'https://www.pinterest.com/search/pins/?q=' + query;
    const openWeb = () => Linking.openURL(webUrl).catch(() => undefined);

    if (Platform.OS === 'web') {
      void openWeb();
      return;
    }

    void (async () => {
      try {
        const canOpen = await Linking.canOpenURL(appUrl);
        if (!canOpen) {
          await openWeb();
          return;
        }
        await Linking.openURL(appUrl);
      } catch {
        await openWeb();
      }
    })();
  };

  const handlePaste = async (quiet = false) => {
    if (pasting) return;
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
            return;
          }
        } catch {
          uri = null;
        }
      }
      if (!uri) {
        if (!quiet) alertNoImage();
        return;
      }
      const permanentUri = Platform.OS === 'web' ? uri : await persistImportedImage(uri);
      imageUriRef.current = permanentUri;
      setImageUri(permanentUri);
    } catch {
      if (!quiet) alertNoImage();
    } finally {
      setPasting(false);
    }
  };
  handlePasteRef.current = handlePaste;

  const chooseFromGallery = async () => {
    try {
      if (Platform.OS !== 'web') {
        const current = await ImagePicker.getMediaLibraryPermissionsAsync();
        const next = current.granted ? current : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!next.granted) return;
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
    } catch {
      // A closed picker or a missing native module leaves the frame as it is.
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
          // Web builds without clipboard image APIs stay on the manual Paste button.
        }
      })();
    });
    return () => subscription.remove();
  }, []);

  const traceParams = () => ({
    title: prompt,
    prompts: [prompt],
    mode: 'single' as const,
    imageUri: imageUri ?? '',
  });

  const openPaywall = (completed = tracesCompleted) => {
    if (!imageUri) return;
    navigation.navigate('Paywall', {
      ...traceParams(),
      intent: 'trace',
      hard: completed >= 2,
    });
  };

  const continueToTrace = () => {
    if (!imageUri) return;
    navigation.navigate('Trace', traceParams());
    try {
      posthog.capture('trace_started', { prompt_text: prompt });
    } catch {
      // A placeholder key must not take the screen down.
    }
  };

  const openCameraGate = () => {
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
          continueToTrace();
          return;
        }
      } catch {
        // Show the slip when the permission read cannot run.
      }
      setCameraSlip(true);
    })();
  };

  const openTrace = () => {
    if (!imageUri) return;
    try {
      posthog.capture('trace_attempted', { is_premium: isPremium });
    } catch {
      // A placeholder key must not take the screen down.
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    if (isPremium) {
      openCameraGate();
      return;
    }
    if (Platform.OS === 'web') {
      void (async () => {
        const completed = await getTracesCompleted();
        setTracesCompleted(completed);
        if (completed >= 2) openPaywall(completed);
        else openCameraGate();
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
        openCameraGate();
        return;
      }
      if (completed >= 2) {
        openPaywall(completed);
        return;
      }
      openCameraGate();
    })();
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
    <View style={[styles.screen, { paddingTop: insets.top }]}>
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
            <Text style={styles.brand}>ArtBlock Studio</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Settings" onPress={() => navigation.navigate('Settings')}>
              <Ionicons name="settings-outline" size={28} color={ink} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <TactileCard
            accessibilityLabel="Import Reference"
            onPress={() => void chooseFromGallery()}
            style={styles.importCard}
          >
            <View style={styles.importIcon}>
              <Ionicons name="images-outline" size={26} color={ink} />
            </View>
            <View style={styles.importCopy}>
              <Text style={styles.importTitle}>Import Reference</Text>
              <Text style={styles.importMeta}>Photos / Paste from Clipboard</Text>
            </View>
            {imageUri ? (
              <View style={styles.importPreview}>
                <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              </View>
            ) : (
              <Ionicons name="chevron-forward" size={22} color={muted} />
            )}
          </TactileCard>

          {imageUri ? (
            <View accessibilityLabel={prompt} style={styles.canvas}>
            {imageUri ? (
              <Image accessibilityIgnoresInvertColors source={{ uri: imageUri }} style={styles.art} resizeMode="contain" />
            ) : null}
            {imageUri ? (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove image" onPress={clearImage} style={styles.clear}>
                <Ionicons name="close" size={20} color={card} />
              </TouchableOpacity>
            ) : null}
            </View>
          ) : null}

          {!imageUri ? (
            <View style={styles.secondaryActions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Paste Image" onPress={() => void handlePaste()} style={styles.pasteButton}>
                <Ionicons name="clipboard-outline" size={18} color={ink} />
                <Text style={styles.pasteText}>Paste</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Pinterest" onPress={searchPinterest} style={styles.pasteButton}>
                <Ionicons name="search-outline" size={18} color={ink} />
                <Text style={styles.pasteText}>Pinterest</Text>
              </Pressable>
            </View>
          ) : null}
          {imageUri ? (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Start Camera Trace" onPress={() => void openTrace()} style={styles.primary}>
              <Text style={styles.primaryText}>Start Camera Trace</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Paste Image"
              accessibilityState={{ disabled: pasting }}
              disabled={pasting}
              onPress={() => void handlePaste()}
              style={styles.primary}
            >
              <Text style={styles.primaryText}>Paste Image</Text>
            </TouchableOpacity>
          )}

          <TactileCard
            accessibilityLabel="Project Lettering"
            onPress={() => setLetteringOpen(true)}
            style={styles.letteringCard}
          >
            <View style={styles.importIcon}>
              <Ionicons name="text-outline" size={24} color={ink} />
            </View>
            <View style={styles.importCopy}>
              <Text style={styles.importTitle}>Project Lettering</Text>
              <Text style={styles.importMeta}>Type, choose a font, trace</Text>
            </View>
            <Ionicons name="chevron-forward" size={22} color={muted} />
          </TactileCard>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Roll an idea"
            onPress={reroll}
            style={styles.rollPill}
          >
            <Text style={styles.rollPillText}>Stuck? Roll an Idea</Text>
            <Ionicons name="dice-outline" size={18} color={ink} />
          </Pressable>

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
          <Modal
            visible={letteringOpen}
            transparent
            animationType="fade"
            onRequestClose={() => setLetteringOpen(false)}
          >
            <View style={styles.letteringBackdrop}>
              <View style={styles.letteringModal}>
                <Text style={styles.letteringTitle}>Project Lettering</Text>
                <TextInput
                  value={letteringText}
                  onChangeText={setLetteringText}
                  placeholder="Short quote or word"
                  placeholderTextColor={muted}
                  maxLength={40}
                  style={styles.letteringInput}
                  autoFocus
                />
                <View style={styles.fontRow}>
                  {(['jakarta', 'inter', 'serif', 'rounded'] as const).map((font) => (
                    <Pressable
                      key={font}
                      accessibilityRole="button"
                      accessibilityState={{ selected: letteringFont === font }}
                      onPress={() => {
                        setLetteringFont(font);
                        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                      }}
                      style={[styles.fontPill, letteringFont === font && styles.fontPillOn]}
                    >
                      <Text style={[styles.fontPillText, letteringFont === font && styles.fontPillTextOn]}>
                        {font === 'serif' ? 'Serif' : font === 'rounded' ? 'Round' : font === 'inter' ? 'Inter' : 'Jakarta'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={!letteringText.trim()}
                  onPress={() => {
                    const text = letteringText.trim();
                    if (!text) return;
                    const params = {
                      title: text,
                      prompts: [text],
                      mode: 'single' as const,
                      textOverlay: { text, font: letteringFont },
                    };
                    setLetteringOpen(false);
                    if (tracesCompleted >= 2 && !isPremium) {
                      navigation.navigate('Paywall', { ...params, intent: 'trace', hard: true });
                    } else {
                      navigation.navigate('Trace', params);
                    }
                  }}
                  style={[styles.letteringLaunch, !letteringText.trim() && styles.disabled]}
                >
                  <Text style={styles.letteringLaunchText}>Launch in Camera</Text>
                </Pressable>
              </View>
            </View>
          </Modal>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: paper,
    paddingHorizontal: 20,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  importCard: {
    minHeight: 112,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#EAE6DF',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  importIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FAF9F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  importCopy: {
    flex: 1,
  },
  importTitle: {
    fontFamily: fonts.headingBold,
    fontSize: 17,
    color: '#141414',
  },
  importMeta: {
    marginTop: 4,
    fontFamily: fonts.body,
    fontSize: 13,
    color: '#6E6A63',
  },
  importPreview: {
    width: 64,
    height: 64,
    borderRadius: 16,
    overflow: 'hidden',
  },
  secondaryActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  pasteButton: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#EAE6DF',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  pasteText: {
    fontFamily: fonts.headingBold,
    fontSize: 14,
    color: '#141414',
  },
  letteringCard: {
    minHeight: 88,
    marginTop: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#EAE6DF',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rollPill: {
    alignSelf: 'center',
    height: 44,
    marginTop: 18,
    paddingHorizontal: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#EAE6DF',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rollPillText: {
    fontFamily: fonts.headingBold,
    fontSize: 14,
    color: '#141414',
  },
  letteringBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,20,20,0.58)',
    justifyContent: 'flex-end',
  },
  letteringModal: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 34,
  },
  letteringTitle: {
    fontFamily: fonts.heading,
    fontSize: 24,
    color: '#141414',
  },
  letteringInput: {
    height: 56,
    marginTop: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EAE6DF',
    paddingHorizontal: 16,
    color: '#141414',
    fontFamily: fonts.headingBold,
    fontSize: 18,
  },
  fontRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  fontPill: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#EAE6DF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fontPillOn: {
    backgroundColor: '#141414',
  },
  fontPillText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: '#6E6A63',
  },
  fontPillTextOn: {
    color: '#FFFFFF',
  },
  letteringLaunch: {
    height: 56,
    borderRadius: 28,
    marginTop: 16,
    backgroundColor: '#FF3366',
    alignItems: 'center',
    justifyContent: 'center',
  },
  letteringLaunchText: {
    fontFamily: fonts.headingBold,
    fontSize: 16,
    color: '#FFFFFF',
  },
  disabled: {
    opacity: 0.5,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  brand: {
    fontFamily: fonts.headingBold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.5,
    color: ink,
  },
  ribbon: {
    height: 64,
    backgroundColor: card,
    borderRadius: 16,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    ...premiumShadow,
  },
  ribbonCopy: {
    flex: 1,
    marginRight: 10,
  },
  ideaLabel: {
    fontFamily: fonts.headingBold,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: muted,
    letterSpacing: 1,
  },
  ideaText: {
    fontFamily: fonts.headingBold,
    fontSize: 15,
    fontWeight: '700',
    color: ink,
  },
  roll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: secondary,
    borderRadius: 16,
    gap: 4,
  },
  rollDice: {
    fontSize: 13,
  },
  rollText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    fontWeight: '600',
    color: ink,
  },
  canvas: {
    width: '100%',
    alignSelf: 'center',
    backgroundColor: card,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 16,
    ...premiumShadow,
  },
  canvasImage: {
    height: 340,
  },
  canvasEmpty: {
    minHeight: 260,
  },
  canvasWithRecent: {
    minHeight: 180,
  },
  empty: {
    flex: 1,
    minHeight: 180,
    borderWidth: 1.5,
    borderColor: inactive,
    borderStyle: 'dashed',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWithRecent: {
    minHeight: 180,
  },
  emptyText: {
    marginTop: 8,
    fontFamily: fonts.body,
    fontSize: 14,
    color: muted,
  },
  art: {
    width: '100%',
    height: '100%',
  },
  clear: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 10,
    backgroundColor: 'rgba(0,0,0,0.40)',
    borderRadius: 14,
    padding: 4,
  },
  hint: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: muted,
    textAlign: 'center',
    marginBottom: 10,
  },
  pair: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  side: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    borderColor: inactive,
    backgroundColor: card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sideText: {
    fontFamily: fonts.headingBold,
    fontSize: 15,
    color: ink,
  },
  primary: {
    height: 56,
    borderRadius: 28,
    backgroundColor: hero,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryText: {
    fontFamily: fonts.headingBold,
    fontSize: 17,
    fontWeight: '700',
    color: card,
  },
  recent: {
    flexShrink: 0,
    marginTop: 20,
  },
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recentTitle: {
    fontFamily: fonts.headingBold,
    fontSize: 17,
    color: ink,
  },
  seeAll: {
    fontFamily: fonts.headingBold,
    fontSize: 14,
    color: hero,
  },
  recentEmpty: {
    marginTop: 12,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: muted,
  },
  recentRow: {
    gap: 12,
    paddingTop: 12,
    paddingBottom: 2,
  },
  recentCard: {
    width: 108,
  },
  recentThumb: {
    width: 108,
    aspectRatio: 3 / 4,
    borderRadius: layout.cardRadius,
    borderWidth: 1,
    borderColor: colors.stroke,
    backgroundColor: card,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentMissing: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: muted,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  recentDate: {
    marginTop: 8,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: muted,
  },
  recentDuration: {
    marginTop: 2,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: muted,
  },
  slipLayer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slipCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: card,
    borderRadius: 24,
    padding: 24,
    gap: 20,
    ...premiumShadow,
  },
  slipText: {
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 22,
    color: ink,
  },
});
