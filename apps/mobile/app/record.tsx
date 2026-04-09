import { Link, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, shape } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';
import { useCreateUploadIntent } from '../src/hooks/use-create-upload-intent';
import { useRuntimeConfig } from '../src/hooks/use-runtime-config';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

export default function RecordScreen() {
  const router = useRouter();
  const configQuery = useRuntimeConfig(true);
  const config = configQuery.data;
  const lastUploadId = useMobileShellStore((state) => state.lastUploadId);
  const createUploadIntent = useCreateUploadIntent();

  return (
    <ScreenShell
      eyebrow="Record"
      title="Camera preview"
      description="Ask for camera and microphone only after record intent. This Phase 2 foundation prepares the upload grant and status recovery path before real capture lands."
    >
      <View style={styles.preview}>
        <View style={styles.innerCircle} />
      </View>
      <View style={styles.controls}>
        <Text style={styles.controlLabel}>
          Max {config?.recording.maxDurationSeconds ?? 30}s • Countdown{' '}
          {config?.recording.countdownSeconds ?? 3}s
        </Text>
      </View>
      <View style={styles.controls}>
        <Text style={styles.controlLabel}>
          Direct uploads stay short-lived. Create an upload slot only when the
          user is actually ready to record and send a clip.
        </Text>
        <Pressable
          disabled={createUploadIntent.isPending}
          onPress={() =>
            createUploadIntent.mutate(undefined, {
              onSuccess: (uploadIntent) => {
                router.push(`/upload/${uploadIntent.uploadId}`);
              },
            })
          }
          style={[
            styles.primaryButton,
            createUploadIntent.isPending && styles.primaryButtonDisabled,
          ]}
        >
          <Text style={styles.primaryButtonText}>
            {createUploadIntent.isPending
              ? 'Preparing upload…'
              : 'Prepare upload status'}
          </Text>
        </Pressable>
        {createUploadIntent.isError ? (
          <Text style={styles.errorText}>
            {createUploadIntent.error instanceof Error
              ? createUploadIntent.error.message
              : 'Could not prepare the upload.'}
          </Text>
        ) : null}
        {lastUploadId ? (
          <Link href={`/upload/${lastUploadId}`} style={styles.linkChip}>
            Reopen latest upload
          </Link>
        ) : null}
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  preview: {
    alignSelf: 'center',
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: colors.surface1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.textPrimary,
  },
  controls: {
    borderRadius: 16,
    backgroundColor: colors.surface1,
    padding: 20,
    gap: 12,
  },
  controlLabel: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  primaryButtonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '600',
  },
  errorText: {
    color: colors.destructive,
    fontSize: 14,
    lineHeight: 20,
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
});
