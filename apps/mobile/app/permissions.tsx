import { useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { Link, useLocalSearchParams } from 'expo-router';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { colors, shape, typography } from '@circle/design-tokens';

import { AppButton } from '../src/components/app-button';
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
      <AppButton
        accessibilityHint="Opens the device settings app so you can change camera and microphone permissions."
        accessibilityLabel="Open device settings"
        label="Open device settings"
        onPress={() => void Linking.openSettings()}
        variant="primary"
      />
      <Link
        accessibilityHint="Returns to the record screen and checks the latest permission state again."
        accessibilityLabel="Try recording again"
        asChild
        href="/record"
      >
        <AppButton
          label="Try recording again"
          surface="solid"
          variant="secondary"
        />
      </Link>
      <Link
        accessibilityHint="Returns to the feed so you can keep using the read path without recording access."
        accessibilityLabel="Keep watching the feed"
        asChild
        href="/"
      >
        <AppButton
          label="Keep watching the feed"
          surface="solid"
          variant="secondary"
        />
      </Link>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface1,
    borderRadius: shape.radiusCard,
    gap: 12,
    padding: 20,
  },
  title: {
    ...typography.title3,
    color: colors.textPrimary,
  },
  body: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
  statusRow: {
    ...typography.subheadline,
    color: colors.textPrimary,
  },
});
