import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors, shape } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';
import { useUploadsList } from '../src/hooks/use-uploads-list';
import {
  getUploadModerationLabel,
  getUploadStatusLabel,
} from '../src/lib/upload-status-ui';

export default function UploadsScreen() {
  const uploadsQuery = useUploadsList();
  const uploads = uploadsQuery.data?.items ?? [];
  const isShowingLocalRecovery = uploadsQuery.isError && uploads.length > 0;

  return (
    <ScreenShell
      eyebrow="Uploads"
      title="Find your upload status"
      description="This recovery surface matters because users should never guess whether their upload vanished or is still under review."
      withBottomNav={false}
    >
      {uploadsQuery.isLoading ? (
        <View style={styles.card}>
          <Text style={styles.title}>Loading uploads…</Text>
          <Text style={styles.body}>
            Recovering the latest known status for this anonymous session.
          </Text>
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
          <Text style={styles.title}>Showing last known local status</Text>
          <Text style={styles.body}>
            The device kept your recent upload states so the recovery path stays
            useful while the network reconnects.
          </Text>
        </View>
      ) : null}
      {!uploadsQuery.isLoading && uploads.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.title}>No uploads yet</Text>
          <Text style={styles.body}>
            Once an upload slot is created, it stays visible here so the user
            can recover what happened later.
          </Text>
        </View>
      ) : null}
      {uploads.map((upload) => (
        <Link
          href={`/upload/${upload.uploadId}`}
          key={upload.uploadId}
          style={styles.uploadCard}
        >
          <Text style={styles.title}>
            {getUploadModerationLabel(upload.moderationStatus)}
          </Text>
          <Text style={styles.body}>
            {getUploadStatusLabel(upload.status, upload.moderationStatus)} •{' '}
            {upload.uploadId}
          </Text>
        </Link>
      ))}
      <Link href="/record" style={styles.linkChip}>
        Prepare a new upload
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
  linkChip: {
    alignSelf: 'flex-start',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    color: colors.background,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 12,
    fontWeight: '600',
  },
  uploadCard: {
    borderRadius: 16,
    backgroundColor: colors.surface1,
    color: colors.textPrimary,
    overflow: 'hidden',
    padding: 20,
  },
});
