import { useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { Link, useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, shape } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';
import {
  formatRecoveryPermissionLabel,
  getPermissionRequirementCopy,
  getRecordingPermissionState,
  parseRecoveryPermissionStatus,
  serializeRecoveryPermissionStatus,
} from '../src/lib/recording-permissions';

export default function PermissionsScreen() {
  const [cameraPermission] = useCameraPermissions();
  const [microphonePermission] = useMicrophonePermissions();
  const params = useLocalSearchParams<{
    camera?: string | string[];
    microphone?: string | string[];
  }>();
  const cameraStatus = cameraPermission
    ? serializeRecoveryPermissionStatus(cameraPermission.granted)
    : parseRecoveryPermissionStatus(params.camera);
  const microphoneStatus = microphonePermission
    ? serializeRecoveryPermissionStatus(microphonePermission.granted)
    : parseRecoveryPermissionStatus(params.microphone);
  const permissionState = getRecordingPermissionState(
    { granted: cameraStatus === 'granted' },
    { granted: microphoneStatus === 'granted' },
  );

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
          {getPermissionRequirementCopy(permissionState)}
        </Text>
        <Text style={styles.statusRow}>
          Camera: {formatRecoveryPermissionLabel(cameraStatus)} {'\n'}
          Microphone: {formatRecoveryPermissionLabel(microphoneStatus)}
        </Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.title}>Notifications</Text>
        <Text style={styles.body}>
          Ask only after a clear value moment, not on first open.
        </Text>
      </View>
      <Pressable
        accessibilityHint="Opens the device settings app so you can change camera and microphone permissions."
        accessibilityLabel="Open device settings"
        accessibilityRole="button"
        onPress={() => void Linking.openSettings()}
        style={styles.primaryButton}
      >
        <Text style={styles.primaryButtonText}>Open device settings</Text>
      </Pressable>
      <Link
        accessibilityHint="Returns to the record screen and checks the latest permission state again."
        accessibilityLabel="Try recording again"
        accessibilityRole="link"
        href="/record"
        style={styles.linkChip}
      >
        Try recording again
      </Link>
      <Link
        accessibilityHint="Returns to the feed so you can keep using the read path without recording access."
        accessibilityLabel="Keep watching the feed"
        accessibilityRole="link"
        href="/"
        style={styles.secondaryLink}
      >
        Keep watching the feed
      </Link>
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
  statusRow: {
    color: colors.textPrimary,
    fontSize: 15,
    lineHeight: 24,
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  primaryButtonText: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '600',
  },
  linkChip: {
    alignSelf: 'flex-start',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface2,
    color: colors.textPrimary,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  secondaryLink: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
});
