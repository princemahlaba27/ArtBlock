import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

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
          <View style={styles.headingRow}>
            <View>
              <Text style={styles.title}>Choose themes</Text>
              <Text style={styles.subtitle}>Pick the ideas you want to see.</Text>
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
            {rouletteThemes.map((promptTheme) => {
              const isLocked = promptTheme.isPro && !isPremium;
              const isEnabled = activeThemeIds.includes(promptTheme.id);
              return (
                <Pressable
                  accessibilityRole="switch"
                  accessibilityLabel={`${promptTheme.name}${isLocked ? ', Pro' : ''}`}
                  accessibilityState={{ checked: isEnabled, disabled: false }}
                  key={promptTheme.id}
                  onPress={() => selectTheme(promptTheme)}
                  style={styles.themeRow}
                >
                  <View style={styles.themeNameGroup}>
                    <View style={[styles.themeDot, { backgroundColor: promptTheme.headerTint }]} />
                    <Text style={styles.themeName}>{promptTheme.name}</Text>
                    {isLocked ? (
                      <View style={styles.proPill}>
                        <Text style={styles.proText}>PRO</Text>
                      </View>
                    ) : null}
                  </View>
                  <Switch
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    pointerEvents="none"
                    value={isEnabled}
                    trackColor={{ false: theme.colors.border, true: theme.colors.accentSoft }}
                    thumbColor={isEnabled ? theme.colors.accent : theme.colors.surface}
                  />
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
    maxHeight: '80%',
    paddingTop: theme.spacing.xl,
    paddingHorizontal: theme.spacing.lg,
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.card,
    borderTopRightRadius: theme.radius.card,
    gap: theme.spacing.md,
  },
  headingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: theme.spacing.sm,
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
    width: theme.spacing.xl,
    height: theme.spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceMuted,
  },
  themeRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  themeNameGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  themeDot: {
    width: theme.spacing.sm,
    height: theme.spacing.sm,
    borderRadius: theme.radius.pill,
  },
  themeName: {
    ...theme.typography.body,
    color: theme.colors.inkPrimary,
  },
  proPill: {
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.proGold,
  },
  proText: {
    ...theme.typography.caption,
    color: theme.colors.inkPrimary,
  },
});
