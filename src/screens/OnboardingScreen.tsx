import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useCallback, useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IdeaRoulette } from '../components/IdeaRoulette';
import { theme } from '../constants/theme';
import { rouletteThemes } from '../data/roulettePrompts';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Welcome'>;

const LAST_SLIDE = 3;
const freePromptThemes = rouletteThemes.filter((promptTheme) => !promptTheme.isPro);

export function OnboardingScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const [slide, setSlide] = useState(0);
  const handleSelectionChange = useCallback(() => {}, []);
  const footerClearance = insets.bottom + theme.spacing.xl * 5;
  const comparisonImageHeight = Math.min(260, Math.max(168, Math.round(height * 0.29)));
  const finishedImageHeight = Math.min(300, Math.max(196, Math.round(height * 0.34)));

  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setSlide(Math.min(LAST_SLIDE, Math.max(0, Math.round(event.nativeEvent.contentOffset.x / width))));
  };

  const advance = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    if (slide < LAST_SLIDE) {
      scrollRef.current?.scrollTo({ x: width * (slide + 1), y: 0, animated: true });
      setSlide((current) => Math.min(LAST_SLIDE, current + 1));
      return;
    }

    navigation.navigate('Paywall', {
      title: 'ArtBlock Pro',
      prompts: [],
      mode: 'single',
      flow: 'onboarding',
    });
  };

  const visitSlide = (index: number) => {
    scrollRef.current?.scrollTo({ x: width * index, y: 0, animated: true });
    setSlide(index);
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        style={styles.pages}
      >
        <View style={[styles.page, { width, height }]}>
          <ExpoImage
            accessibilityIgnoresInvertColors
            source={require('../../assets/onboarding/hero-trace.jpg')}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={250}
          />
          <LinearGradient
            colors={[theme.colors.transparent, theme.colors.hudDark]}
            locations={[0, 1]}
            style={[StyleSheet.absoluteFill, styles.heroFade]}
          />
          <View
            style={[
              StyleSheet.absoluteFill,
              styles.heroContent,
              {
                paddingTop: insets.top + theme.spacing.xl,
                paddingBottom: insets.bottom + theme.spacing.xl * 5,
              },
            ]}
          >
            <Text style={styles.heroBrand}>ArtBlock</Text>
            <View style={styles.heroCopy}>
              <Text style={styles.heroEyebrow}>A SMALL IDEA, MADE TANGIBLE</Text>
              <Text style={styles.heroTitle}>Turn any idea into real paper art</Text>
              <Text style={styles.heroSubtitle}>
                Find a reference, lay out your paper, and make something by hand.
              </Text>
            </View>
          </View>
        </View>

        <View
          style={[
            styles.page,
            styles.lightPage,
            {
              width,
              height,
              paddingTop: insets.top + theme.spacing.xl,
              paddingBottom: footerClearance,
            },
          ]}
        >
          <View style={styles.slideIntro}>
            <Text style={styles.eyebrow}>A PROMPT WITH A LITTLE SPARK</Text>
            <Text style={styles.heading}>Find your next drawing.</Text>
            <Text style={styles.description}>
              Spin both drums, or hold one reel while the other changes.
            </Text>
          </View>
          <View style={styles.middleZone}>
            <View style={styles.roulette}>
              <IdeaRoulette
                activeThemes={freePromptThemes}
                onSelectionChange={handleSelectionChange}
              />
            </View>
            <View style={styles.hintRow}>
              <Ionicons
                name="hand-left-outline"
                size={theme.typography.body.fontSize}
                color={theme.colors.inkSecondary}
              />
              <Text style={styles.hint}>Try a spin. This is the real prompt reel.</Text>
            </View>
          </View>
        </View>

        <View
          style={[
            styles.page,
            styles.lightPage,
            {
              width,
              height,
              paddingTop: insets.top + theme.spacing.xl,
              paddingBottom: footerClearance,
            },
          ]}
        >
          <View style={styles.slideIntro}>
            <Text style={styles.eyebrow}>TWO WAYS TO TRACE</Text>
            <Text style={styles.heading}>Set up in about 10 seconds.</Text>
            <Text style={styles.description}>
              Choose the setup that suits your table. Both keep your reference close while you draw.
            </Text>
          </View>
          <View style={styles.middleZone}>
            <View style={styles.comparison}>
              <View style={styles.comparisonCard}>
                <ExpoImage
                  accessibilityIgnoresInvertColors
                  source={require('../../assets/onboarding/camera-cup-setup.jpg')}
                  style={[styles.comparisonImage, { height: comparisonImageHeight }]}
                  contentFit="cover"
                  transition={250}
                />
                <View style={styles.comparisonCopy}>
                  <Text numberOfLines={1} style={styles.comparisonTitle}>Camera Trace</Text>
                  <Text numberOfLines={2} style={styles.comparisonDetail}>Rest your phone above the page.</Text>
                </View>
              </View>
              <View style={styles.comparisonCard}>
                <ExpoImage
                  accessibilityIgnoresInvertColors
                  source={require('../../assets/onboarding/lightbox-paper.jpg')}
                  style={[styles.comparisonImage, { height: comparisonImageHeight }]}
                  contentFit="cover"
                  transition={250}
                />
                <View style={styles.comparisonCopy}>
                  <Text numberOfLines={1} style={styles.comparisonTitle}>Screen Lightbox</Text>
                  <Text numberOfLines={2} style={styles.comparisonDetail}>Lay thin paper over the screen.</Text>
                </View>
              </View>
            </View>
            <View style={styles.note}>
              <Ionicons
                name="checkmark-circle-outline"
                size={theme.typography.body.fontSize}
                color={theme.colors.accent}
              />
              <Text style={styles.noteText}>No camera access is needed for Screen Lightbox.</Text>
            </View>
          </View>
        </View>

        <View
          style={[
            styles.page,
            styles.lightPage,
            {
              width,
              height,
              paddingTop: insets.top + theme.spacing.xl,
              paddingBottom: footerClearance,
            },
          ]}
        >
          <View style={styles.slideIntro}>
            <Text style={styles.eyebrow}>MAKE IT YOURS</Text>
            <Text style={styles.heading}>A finished sketch is only the beginning.</Text>
            <Text style={styles.description}>
              Save your drawings, revisit the ideas you love, and build a sketchbook that feels like yours.
            </Text>
          </View>
          <View style={styles.middleZone}>
            <ExpoImage
              accessibilityIgnoresInvertColors
              source={require('../../assets/onboarding/finished-sketchbook.jpg')}
              style={[styles.finishedImage, { height: finishedImageHeight }]}
              contentFit="cover"
              transition={250}
            />
            <View style={styles.finalNote}>
              <Ionicons
                name="book-outline"
                size={theme.typography.section.fontSize}
                color={theme.colors.accent}
              />
              <Text style={styles.finalNoteText}>Your first two traces are on us.</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            paddingBottom: insets.bottom + theme.spacing.lg,
            backgroundColor: slide === 0 ? theme.colors.transparent : theme.colors.background,
          },
        ]}
      >
        <View style={styles.pagination} accessibilityLabel={`Onboarding step ${slide + 1} of 4`}>
          {[0, 1, 2, 3].map((index) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Go to onboarding screen ${index + 1}`}
              key={index}
              onPress={() => visitSlide(index)}
              style={[
                styles.dot,
                index === slide && styles.dotActive,
                slide === 0 && styles.heroDot,
                slide === 0 && index === slide && styles.heroDotActive,
              ]}
            />
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={slide === LAST_SLIDE ? 'See Pro plans' : 'Continue'}
          onPress={advance}
          style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
        >
          <Text style={styles.primaryText}>{slide === LAST_SLIDE ? 'See Pro plans' : 'Continue'}</Text>
          <Ionicons
            name="arrow-forward"
            size={theme.typography.body.fontSize}
            color={theme.colors.surface}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  pages: {
    flex: 1,
  },
  page: {
    flex: 1,
    overflow: 'hidden',
  },
  lightPage: {
    paddingHorizontal: theme.spacing.lg,
    gap: theme.spacing.md,
    justifyContent: 'flex-start',
    backgroundColor: theme.colors.background,
  },
  slideIntro: {
    gap: theme.spacing.xs,
  },
  middleZone: {
    flex: 1,
    justifyContent: 'center',
    gap: theme.spacing.md,
  },
  heroFade: {
    top: '35%',
  },
  heroContent: {
    paddingHorizontal: theme.spacing.xl,
    justifyContent: 'space-between',
  },
  heroBrand: {
    ...theme.typography.section,
    color: theme.colors.surface,
  },
  heroCopy: {
    gap: theme.spacing.sm,
  },
  heroEyebrow: {
    ...theme.typography.caption,
    color: theme.colors.surfaceMuted,
  },
  heroTitle: {
    ...theme.typography.display,
    color: theme.colors.surface,
  },
  heroSubtitle: {
    ...theme.typography.body,
    color: theme.colors.surfaceMuted,
  },
  eyebrow: {
    ...theme.typography.caption,
    color: theme.colors.accent,
  },
  heading: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  description: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  roulette: {
    justifyContent: 'center',
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  hint: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
    textTransform: 'none',
  },
  comparison: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: theme.spacing.sm,
  },
  comparisonCard: {
    flex: 1,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
  },
  comparisonImage: {
    width: '100%',
  },
  comparisonCopy: {
    minHeight: theme.spacing.xl * 3,
    padding: theme.spacing.sm,
    gap: theme.spacing.xs,
  },
  comparisonTitle: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  comparisonDetail: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
    textTransform: 'none',
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    padding: theme.spacing.md,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surface,
  },
  noteText: {
    flex: 1,
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
    textTransform: 'none',
  },
  finishedImage: {
    width: '100%',
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surfaceMuted,
  },
  finalNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.surface,
  },
  finalNoteText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    gap: theme.spacing.md,
  },
  pagination: {
    flexDirection: 'row',
    alignSelf: 'center',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  dot: {
    width: theme.spacing.sm,
    height: theme.spacing.sm,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.border,
  },
  dotActive: {
    width: theme.spacing.xl,
    backgroundColor: theme.colors.accent,
  },
  heroDot: {
    backgroundColor: theme.colors.surfaceMuted,
  },
  heroDotActive: {
    backgroundColor: theme.colors.surface,
  },
  primary: {
    minHeight: theme.spacing.xl * 2 + theme.spacing.xs / 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
  },
  primaryPressed: {
    opacity: 0.85,
  },
  primaryText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.surface,
  },
});
