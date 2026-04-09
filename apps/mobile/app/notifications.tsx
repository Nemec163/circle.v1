import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';

export default function NotificationsScreen() {
  return (
    <ScreenShell
      eyebrow="Notifications"
      title="Stay in the loop"
      description="Publish, moderation, and system updates land here. Humane status copy matters more than raw backend state."
    >
      <View style={styles.card}>
        <Text style={styles.title}>No notifications yet</Text>
        <Text style={styles.body}>
          When your circle is ready or moderation changes, this inbox should
          explain what happened clearly.
        </Text>
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    backgroundColor: colors.surface1,
    padding: 20,
    gap: 12,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  body: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
});
