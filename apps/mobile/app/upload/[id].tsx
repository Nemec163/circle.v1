import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, shape } from '@circle/design-tokens';

import { ScreenShell } from '../../src/components/screen-shell';
import { useUploadStatus } from '../../src/hooks/use-upload-status';
import { useRuntimeConfig } from '../../src/hooks/use-runtime-config';
import { mobileApiClient } from '../../src/lib/circle-api-client';

export default function UploadDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const queryClient = useQueryClient();
  const configQuery = useRuntimeConfig(true);
  const uploadQuery = useUploadStatus(id);
  const uploadStatus = uploadQuery.data;
  const clientComplete = useMutation({
    mutationFn: async () => mobileApiClient.markUploadClientComplete(id!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['uploads'] });
      await queryClient.invalidateQueries({ queryKey: ['upload-status', id] });
    },
  });

  return (
    <ScreenShell
      eyebrow="Upload status"
      title={statusTitle(uploadStatus?.status)}
      description={
        configQuery.data?.copy.moderationNotice ??
        'Uploads may stay visible to you while under review.'
      }
      withBottomNav={false}
    >
      <View style={styles.card}>
        <Text style={styles.label}>Current upload</Text>
        <Text style={styles.value}>{id ?? 'missing'}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Status</Text>
        <Text style={styles.value}>
          {uploadQuery.isLoading
            ? 'Loading…'
            : uploadQuery.isError
              ? 'Unavailable'
              : statusLabel(uploadStatus?.status)}
        </Text>
        <Text style={styles.body}>
          {uploadCopy(uploadStatus?.status, uploadStatus?.failureMessage)}
        </Text>
      </View>
      {uploadStatus ? (
        <View style={styles.card}>
          <Text style={styles.label}>Moderation</Text>
          <Text style={styles.value}>
            {uploadStatus.moderationStatus === 'published'
              ? 'Published'
              : uploadStatus.moderationStatus === 'rejected'
                ? 'Rejected'
                : 'Under review'}
          </Text>
        </View>
      ) : null}
      {uploadStatus?.status === 'waiting_for_upload' ? (
        <Pressable
          disabled={clientComplete.isPending}
          onPress={() => void clientComplete.mutateAsync()}
          style={[
            styles.primaryButton,
            clientComplete.isPending && styles.primaryButtonDisabled,
          ]}
        >
          <Text style={styles.primaryButtonText}>
            {clientComplete.isPending ? 'Updating…' : 'I finished the upload'}
          </Text>
        </Pressable>
      ) : null}
    </ScreenShell>
  );
}

function statusTitle(status?: string) {
  switch (status) {
    case 'failed':
      return 'Upload needs attention';
    case 'processing':
      return 'Processing your circle…';
    case 'ready':
      return 'Your circle is waiting for review';
    case 'waiting_for_upload':
      return 'Upload is ready to start';
    default:
      return 'Preparing your circle...';
  }
}

function statusLabel(status?: string) {
  switch (status) {
    case 'failed':
      return 'Failed';
    case 'processing':
      return 'Processing';
    case 'ready':
      return 'Under review';
    case 'uploading':
      return 'Uploading';
    case 'waiting_for_upload':
      return 'Waiting for upload';
    default:
      return 'Preparing…';
  }
}

function uploadCopy(status?: string, failureMessage?: string | null) {
  switch (status) {
    case 'failed':
      return failureMessage ?? 'The upload needs to be retried.';
    case 'processing':
      return 'Server truth is catching up while Mux finishes processing.';
    case 'ready':
      return 'The uploader can see this status immediately, even while the clip stays shadowed from the public feed.';
    case 'waiting_for_upload':
      return 'The upload slot exists. Once transport finishes, this screen should keep telling the user what happened next.';
    default:
      return 'We are recovering the latest known status now.';
  }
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
    fontSize: 18,
    fontWeight: '600',
  },
  body: {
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
});
