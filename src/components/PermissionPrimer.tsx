import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';

type Props = {
  visible: boolean;
  title: string;
  body: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onDismiss: () => void;
};

export function PermissionPrimer({
  visible,
  title,
  body,
  confirmLabel = 'Continue',
  onConfirm,
  onDismiss,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.body}>{body}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={onConfirm}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>{confirmLabel}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onDismiss} style={styles.link}>
            <Text style={styles.linkText}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: theme.colors.hudDark,
    justifyContent: 'flex-end',
    padding: theme.spacing.lg,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.card,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    ...theme.shadows.studioCard,
  },
  title: {
    ...theme.typography.title,
    color: theme.colors.inkPrimary,
  },
  body: {
    ...theme.typography.body,
    color: theme.colors.inkSecondary,
  },
  primary: {
    marginTop: theme.spacing.sm,
    minHeight: theme.spacing.xl * 2,
    borderRadius: theme.radius.button,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.inkPrimary,
  },
  link: {
    minHeight: theme.spacing.xl + theme.spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    ...theme.typography.bodyStrong,
    color: theme.colors.accent,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
