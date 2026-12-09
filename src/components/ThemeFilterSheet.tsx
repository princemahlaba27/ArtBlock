import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';
import { rouletteThemes, type RouletteTheme, type RouletteThemeId } from '../data/roulettePrompts';

type Props = {
  visible: boolean;
  activeThemeIds: readonly RouletteThemeId[];
  isPremium: boolean;
  onDismiss: () => void;
  onToggle: (promptTheme: RouletteTheme) => void;
  onProThemePress: (promptTheme: RouletteTheme) => void;
};

export function ThemeFilterSheet({
  visible,
  activeThemeIds,
  isPremium,
  onDismiss,
  onToggle,
  onProThemePress,
}: Props) {
  const insets = useSafeAreaInsets();

  const selectTheme = (promptTheme: RouletteTheme) => {
    if (promptTheme.isPro && !isPremium) {
      onProThemePress(promptTheme);
      return;
    }
    onToggle(promptTheme);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel="Close themes" onPress={onDismiss} style={StyleSheet.absoluteFill} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + theme.spacing.lg }]}>
          <View style={styles.handle} />
          <View style={styles.headingRow}>
            <View style={styles.headingCopy}>
              <Text style={styles.title}>Choose themes</Text>
              <Text numberOfLines={2} style={styles.subtitle}>
                Choose what appears on your prompt reel (at least 1 active).
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close themes"
              onPress={onDismiss}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={theme.typography.section.fontSize} color={theme.colors.inkPrimary} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {rouletteThemes.map((promptTheme, index) => {
              const isLocked = promptTheme.isPro && !isPremium;
              const isEnabled = activeThemeIds.includes(promptTheme.id);
              const isOnlyActive = isEnabled && activeThemeIds.length <= 1;
              return (
                <Pressable
                  accessibilityRole="switch"
                  accessibilityLabel={`${promptTheme.name}${isLocked ? ', Pro' : ''}`}
                  accessibilityHint={isOnlyActive ? 'At least one theme stays active' : undefined}
                  accessibilityState={{ checked: isEnabled, disabled: false }}
                  aria-checked={isEnabled}
                  key={promptTheme.id}
                  onPress={() => selectTheme(promptTheme)}
                  style={[styles.themeRow, index < rouletteThemes.length - 1 && styles.themeRowRule]}
                >
                  <View style={styles.themeNameGroup}>
                    <View style={[styles.themeDot, { backgroundColor: promptTheme.headerTint }]} />
                    <Text numberOfLines={1} style={styles.themeName}>{promptTheme.name}</Text>
                    {isLocked ? (
                      <View style={styles.proPill}>
                        <Text style={styles.proText}>PRO</Text>
                      </View>
                    ) : null}
                  </View>
                  <View
                    style={[
                      styles.toggleTrack,
                      isEnabled && styles.toggleTrackOn,
                      isOnlyActive && styles.toggleTrackLocked,
                    ]}
                  >
                    <View style={styles.toggleThumb} />
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: theme.colors.hudDark,
  },
  sheet: {
    width: '100%',
    maxHeight: '80%',
    paddingTop: theme.spacing.xl,
    paddingHorizontal: theme.spacing.lg,
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.card,
    borderTopRightRadius: theme.radius.card,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    gap: theme.spacing.md,
  },
  handle: {
    width: theme.spacing.xl * 2,
    height: theme.spacing.xs,
    alignSelf: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.border,
  },
  headingRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingBottom: theme.spacing.sm,
  },
  headingCopy: {
    flex: 1,
  },
  title: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
    marginTop: theme.spacing.xs,
  },
  closeButton: {
    width: theme.spacing.xl + theme.spacing.sm + theme.spacing.xs,
    height: theme.spacing.xl + theme.spacing.sm + theme.spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceMuted,
  },
  themeRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.md - theme.spacing.xs,
    backgroundColor: theme.colors.surface,
  },
  themeRowRule: {
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  toggleTrack: {
    width: theme.spacing.xl * 2,
    height: theme.spacing.xl,
    padding: theme.spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.border,
  },
  toggleTrackOn: {
    justifyContent: 'flex-end',
    backgroundColor: theme.colors.accent,
  },
  toggleTrackLocked: {
    opacity: 0.78,
  },
  toggleThumb: {
    width: theme.spacing.md,
    height: theme.spacing.md,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
  },
  themeNameGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingRight: theme.spacing.sm,
  },
  themeDot: {
    width: theme.spacing.sm,
    height: theme.spacing.sm,
    borderRadius: theme.radius.pill,
    flexShrink: 0,
  },
  themeName: {
    ...theme.typography.body,
    color: theme.colors.inkPrimary,
    flexShrink: 1,
  },
  proPill: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs / 2,
    borderRadius: theme.spacing.xs,
    backgroundColor: theme.colors.proGold,
  },
  proText: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
  },
});
