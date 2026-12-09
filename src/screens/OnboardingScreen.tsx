import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Ionicons from '@expo/vector-icons/Ionicons';
import Slider from '@react-native-community/slider';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { theme } from '../constants/theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Welcome'>;

export function OnboardingScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [opacity, setOpacity] = useState(0.65);

  const continueToStudioPreview = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    navigation.navigate('Paywall', {
      title: 'ArtBlock Pro',
      prompts: [],
      mode: 'single',
      flow: 'onboarding',
    });
  };

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top + theme.spacing.md, paddingBottom: insets.bottom + theme.spacing.md },
      ]}
    >
      <View style={styles.brandRow}>
        <Text style={styles.brand}>ArtBlock</Text>
        <View style={styles.demoLabel}>
          <View style={styles.liveDot} />
          <Text style={styles.demoLabelText}>TRY THE LIGHTBOX</Text>
        </View>
      </View>

      <View style={styles.intro}>
        <Text style={styles.eyebrow}>A REAL DRAWING TOOL, RIGHT AWAY</Text>
        <Text style={styles.heading}>Trace a line. Find your rhythm.</Text>
        <Text style={styles.subtitle}>
          This is the Screen Lightbox. Adjust the guide opacity, then lay paper over your phone to trace.
        </Text>
      </View>

      <View style={styles.preview}>
        <View style={styles.previewHeader}>
          <View style={styles.previewTitleGroup}>
            <Ionicons
              name="layers-outline"
              size={theme.typography.body.fontSize}
              color={theme.colors.inkSecondary}
            />
            <Text style={styles.previewTitle}>BOTANICAL LINE ART</Text>
          </View>
          <Text style={styles.previewMode}>DEMO</Text>
        </View>

        <View style={styles.paper}>
          <Svg width="100%" height="100%" viewBox="0 0 360 420" preserveAspectRatio="xMidYMid meet">
            <Path
              d="M182 385 C176 330 187 284 175 236 C166 199 177 165 176 123"
              fill="none"
              stroke={theme.colors.inkPrimary}
              strokeWidth={3}
              strokeLinecap="round"
              opacity={opacity}
            />
            <Path
              d="M177 258 C144 230 117 203 94 166 M178 218 C211 194 236 165 253 129 M176 307 C143 287 120 263 102 232 M179 174 C155 151 143 129 139 99"
              fill="none"
              stroke={theme.colors.inkPrimary}
              strokeWidth={2.5}
              strokeLinecap="round"
              opacity={opacity}
            />
            <Path
              d="M143 230 C108 231 88 211 86 180 C117 181 138 197 143 230 Z M211 194 C212 160 231 140 260 136 C258 167 240 187 211 194 Z M142 286 C109 289 88 273 82 245 C113 242 135 258 142 286 Z M157 151 C131 139 120 119 123 94 C148 105 160 124 157 151 Z M198 252 C224 226 250 222 274 237 C254 258 228 264 198 252 Z"
              fill="none"
              stroke={theme.colors.inkPrimary}
              strokeWidth={2}
              strokeLinejoin="round"
              opacity={opacity}
            />
            <Path
              d="M88 180 C107 194 123 210 143 230 M260 136 C241 157 228 176 211 194 M82 245 C105 257 125 270 142 286 M123 94 C139 112 149 131 157 151 M274 237 C248 239 223 246 198 252"
              fill="none"
              stroke={theme.colors.inkPrimary}
              strokeWidth={1.5}
              strokeLinecap="round"
              opacity={opacity * 0.8}
            />
          </Svg>
        </View>

        <View style={styles.sliderGroup}>
          <View style={styles.sliderLabels}>
            <Text style={styles.sliderLabel}>GUIDE OPACITY</Text>
            <Text style={styles.sliderValue}>{Math.round(opacity * 100)}%</Text>
          </View>
          <Slider
            accessibilityLabel="Guide opacity"
            accessibilityValue={{ min: 10, max: 100, now: Math.round(opacity * 100) }}
            minimumValue={0.1}
            maximumValue={1}
            step={0.01}
            value={opacity}
            onValueChange={setOpacity}
            minimumTrackTintColor={theme.colors.accent}
            maximumTrackTintColor={theme.colors.border}
            thumbTintColor={theme.colors.accent}
          />
        </View>
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerNote}>No camera access needed for this lightbox demo.</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue"
          onPress={continueToStudioPreview}
          style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
        >
          <Text style={styles.primaryText}>Continue</Text>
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
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    backgroundColor: theme.colors.background,
  },
  brandRow: {
    minHeight: theme.spacing.xl + theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: {
    ...theme.typography.section,
    color: theme.colors.inkPrimary,
  },
  demoLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
  },
  liveDot: {
    width: theme.spacing.xs,
    height: theme.spacing.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.success,
  },
  demoLabelText: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
  },
  intro: {
    gap: theme.spacing.xs,
  },
  eyebrow: {
    ...theme.typography.caption,
    color: theme.colors.accent,
  },
  heading: {
    ...theme.typography.display,
    color: theme.colors.inkPrimary,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  preview: {
    flex: 1,
    minHeight: theme.spacing.xl * 12,
    gap: theme.spacing.sm,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.card,
    backgroundColor: theme.colors.surface,
  },
  previewHeader: {
    minHeight: theme.spacing.xl + theme.spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  previewTitle: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
  },
  previewMode: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
  },
  paper: {
    flex: 1,
    minHeight: theme.spacing.xl * 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.background,
  },
  sliderGroup: {
    gap: theme.spacing.xs,
  },
  sliderLabels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sliderLabel: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
  },
  sliderValue: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  footer: {
    gap: theme.spacing.sm,
  },
  footerNote: {
    ...theme.typography.caption,
    color: theme.colors.inkSecondary,
    textAlign: 'center',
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
