import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';

export default function PermissionsScreen() {
  return (
    <ScreenShell
      eyebrow="Permissions"
      title="Recover access"
      description="If camera, mic, or notifications are denied, the app still needs a usable read path plus a clear way back to settings."
      withBottomNav={false}
    >
      <View style={styles.card}>
        <Text style={styles.title}>Camera and microphone</Text>
        <Text style={styles.body}>
          Request only after record intent. If denied, explain how to re-enable
          them in settings.
        </Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.title}>Notifications</Text>
        <Text style={styles.body}>
          Ask only after a clear value moment, not on first open.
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
