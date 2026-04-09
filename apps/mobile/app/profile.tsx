import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors, shape } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';

export default function ProfileScreen() {
  return (
    <ScreenShell
      eyebrow="Profile"
      title="Your circles"
      description="Profile is the right-side tab. Settings stays one step deeper, just like the canonical monochrome screens."
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>◉</Text>
      </View>
      <View style={styles.actions}>
        <Link href="/uploads" style={styles.linkChip}>
          Upload history
        </Link>
        <Link href="/settings" style={styles.linkChip}>
          Settings
        </Link>
        <Link href="/notifications" style={styles.linkChip}>
          Notifications
        </Link>
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignSelf: 'center',
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: colors.surface1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.textPrimary,
    fontSize: 40,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  linkChip: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface1,
    color: colors.textPrimary,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
});
