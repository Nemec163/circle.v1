import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, shape } from '@circle/design-tokens';
import type { UploadStatus } from '@circle/contracts';

import { ScreenShell } from '../src/components/screen-shell';
import { useDeleteUpload } from '../src/hooks/use-delete-upload';
import { useUploadsList } from '../src/hooks/use-uploads-list';
import { getUploadStatusLabel } from '../src/lib/upload-status-ui';

export default function UploadsScreen() {
  const router = useRouter();
  const uploadsQuery = useUploadsList();
  const deleteUpload = useDeleteUpload();
  const uploads = uploadsQuery.data?.items ?? [];
  const isShowingLocalRecovery = uploadsQuery.isError && uploads.length > 0;
  const liveCount = uploads.filter(
    (upload) => upload.moderationStatus === 'published',
  ).length;
  const activeCount = uploads.filter((upload) =>
    ['waiting_for_upload', 'uploading', 'processing'].includes(upload.status),
  ).length;

  return (
    <ScreenShell
      eyebrow="Uploads"
      title="Your circles"
      description="Check what is sending, under review, live, or needs a retry."
      withBottomNav={false}
    >
      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{uploads.length}</Text>
          <Text style={styles.summaryLabel}>Total</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{activeCount}</Text>
          <Text style={styles.summaryLabel}>Active</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{liveCount}</Text>
          <Text style={styles.summaryLabel}>Live</Text>
        </View>
      </View>
      {uploadsQuery.isLoading ? (
        <View style={styles.card}>
          <Text style={styles.title}>Loading uploads…</Text>
          <Text style={styles.body}>Checking your latest circle status.</Text>
        </View>
      ) : null}
      {uploadsQuery.isError && uploads.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.title}>Could not load uploads</Text>
          <Text style={styles.body}>
            {uploadsQuery.error instanceof Error
              ? uploadsQuery.error.message
              : 'Please retry in a moment.'}
          </Text>
        </View>
      ) : null}
      {isShowingLocalRecovery ? (
        <View style={styles.card}>
          <Text style={styles.title}>Showing saved status</Text>
          <Text style={styles.body}>
            The network is unavailable, so these are the latest statuses saved
            on this device.
          </Text>
        </View>
      ) : null}
      {!uploadsQuery.isLoading && uploads.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.title}>No uploads yet</Text>
          <Text style={styles.body}>
            Record a circle and it will appear here while it sends and after it
            goes live.
          </Text>
        </View>
      ) : null}
      {uploads.map((upload) => (
        <View
          key={upload.uploadId}
          style={[
            styles.uploadCard,
            upload.moderationStatus === 'published' && styles.uploadCardLive,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/upload/${upload.uploadId}`)}
            style={styles.uploadMain}
          >
            <View style={styles.uploadHeader}>
              <Text style={styles.title}>{getUploadCardTitle(upload)}</Text>
              <Text style={styles.statusPill}>
                {getUploadStatusLabel(upload.status, upload.moderationStatus)}
              </Text>
            </View>
            <Text style={styles.body}>{getUploadCardCopy(upload)}</Text>
            <Text style={styles.meta}>{shortUploadId(upload.uploadId)}</Text>
          </Pressable>
          <View style={styles.uploadActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/upload/${upload.uploadId}`)}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Open</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={deleteUpload.isPending}
              onPress={() => deleteUpload.mutate(upload.uploadId)}
              style={[
                styles.destructiveButton,
                deleteUpload.isPending &&
                  deleteUpload.variables === upload.uploadId &&
                  styles.buttonDisabled,
              ]}
            >
              <Text style={styles.destructiveButtonText}>
                {deleteUpload.isPending &&
                deleteUpload.variables === upload.uploadId
                  ? 'Deleting…'
                  : getDeleteLabel(upload)}
              </Text>
            </Pressable>
          </View>
        </View>
      ))}
      {deleteUpload.isError ? (
        <Text style={styles.errorText}>
          {deleteUpload.error instanceof Error
            ? deleteUpload.error.message
            : 'Could not delete this upload.'}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/record')}
        style={styles.primaryButton}
      >
        <Text style={styles.primaryButtonText}>Record a circle</Text>
      </Pressable>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryCard: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: colors.surface1,
    padding: 16,
    gap: 4,
  },
  summaryValue: {
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '700',
  },
  summaryLabel: {
    color: colors.textSecondary,
    fontSize: 13,
  },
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
  meta: {
    color: colors.textMuted,
    fontSize: 13,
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
  uploadCard: {
    borderRadius: 16,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.surface2,
    overflow: 'hidden',
  },
  uploadCardLive: {
    borderColor: colors.textPrimary,
  },
  uploadMain: {
    padding: 20,
    gap: 10,
  },
  uploadHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  statusPill: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface2,
    color: colors.textPrimary,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingVertical: 7,
    fontSize: 12,
    fontWeight: '600',
  },
  uploadActions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  secondaryButton: {
    flex: 1,
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface2,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  secondaryButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  destructiveButton: {
    flex: 1,
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    borderWidth: 1,
    borderColor: colors.destructive,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  destructiveButtonText: {
    color: colors.destructive,
    fontSize: 15,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  errorText: {
    color: colors.destructive,
    fontSize: 14,
    lineHeight: 20,
  },
});

function getUploadCardTitle(upload: UploadStatus) {
  if (upload.status === 'failed') {
    return 'Needs attention';
  }

  if (upload.status === 'ready' && upload.moderationStatus === 'published') {
    return 'Live circle';
  }

  if (upload.status === 'ready') {
    return 'Ready';
  }

  if (upload.status === 'processing') {
    return 'Almost there';
  }

  return 'Draft upload';
}

function getUploadCardCopy(upload: UploadStatus) {
  if (upload.status === 'failed') {
    return upload.failureMessage ?? 'This upload did not finish.';
  }

  if (upload.status === 'ready' && upload.moderationStatus === 'published') {
    return 'This circle is visible in the feed.';
  }

  if (upload.status === 'ready' && upload.moderationStatus === 'rejected') {
    return 'This circle is not visible in the feed.';
  }

  if (upload.status === 'ready') {
    return 'The clip is ready and waiting for review.';
  }

  if (upload.status === 'processing') {
    return 'The clip is being prepared.';
  }

  return 'The upload is waiting for a saved recording.';
}

function getDeleteLabel(upload: UploadStatus) {
  return upload.status === 'ready' ? 'Delete' : 'Cancel';
}

function shortUploadId(uploadId: string) {
  return `#${uploadId.slice(0, 8)}`;
}
