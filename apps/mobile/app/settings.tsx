import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';

export default function SettingsScreen() {
  return (
    <ScreenShell
      eyebrow="Settings"
      title="Settings"
      description="App details and upload recovery."
      withBottomNav={false}
    >
      <View style={styles.card}>
        <Text style={styles.label}>App</Text>
        <Text style={styles.value}>Circle</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Uploads</Text>
        <Text style={styles.value}>
          Upload history is saved on this device so unfinished circles can be
          recovered.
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
