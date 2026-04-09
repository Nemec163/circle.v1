import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';

export default function SettingsScreen() {
  return (
    <ScreenShell
      eyebrow="Settings"
      title="Keep it simple"
      description="Support, recovery, and app info belong here without crowding the tab bar."
      withBottomNav={false}
    >
      <View style={styles.card}>
        <Text style={styles.label}>App</Text>
        <Text style={styles.value}>Circle mobile MVP</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Session</Text>
        <Text style={styles.value}>
          Anonymous session recovery stays available through upload history and
          config-backed copy.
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
    gap: 8,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  value: {
    color: colors.textPrimary,
    fontSize: 16,
    lineHeight: 24,
  },
});
