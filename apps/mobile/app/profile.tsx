import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors, shape } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';
import { useUploadsList } from '../src/hooks/use-uploads-list';

export default function ProfileScreen() {
  const uploadsQuery = useUploadsList();
  const uploads = uploadsQuery.data?.items ?? [];
  const publishedCount = uploads.filter(
    (upload) => upload.moderationStatus === 'published',
  ).length;
  const reviewingCount = uploads.filter(
    (upload) =>
      upload.status === 'ready' && upload.moderationStatus === 'under_review',
  ).length;
  const needsAttentionCount = uploads.filter(
    (upload) => upload.status === 'failed',
  ).length;

  return (
    <ScreenShell
      eyebrow="Profile"
      title="Your circles"
      description="Everything you share stays easy to find."
    >
      <View style={styles.identityCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>circle</Text>
        </View>
        <View style={styles.identityCopy}>
          <Text style={styles.name}>Anonymous creator</Text>
          <Text style={styles.body}>
            Drafts and uploads stay connected on this device.
          </Text>
        </View>
      </View>
      <View style={styles.stats}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{publishedCount}</Text>
          <Text style={styles.statLabel}>Live</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{reviewingCount}</Text>
          <Text style={styles.statLabel}>Review</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{needsAttentionCount}</Text>
          <Text style={styles.statLabel}>Retry</Text>
        </View>
      </View>
      {uploadsQuery.isError ? (
        <Text style={styles.errorText}>Upload stats could not refresh.</Text>
      ) : null}
      <View style={styles.actions}>
        <Link href="/uploads" style={styles.primaryAction}>
          My uploads
        </Link>
        <Link href="/notifications" style={styles.secondaryAction}>
          Notifications
        </Link>
        <Link href="/settings" style={styles.secondaryAction}>
          Settings
        </Link>
      </View>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  identityCard: {
    borderRadius: 16,
    backgroundColor: colors.surface1,
    padding: 20,
    gap: 18,
    alignItems: 'center',
  },
  avatar: {
    width: 128,
    height: 128,
    borderRadius: 64,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '600',
    textTransform: 'lowercase',
  },
  identityCopy: {
    alignItems: 'center',
    gap: 8,
  },
  name: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '600',
  },
  body: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  stats: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: colors.surface1,
    padding: 16,
    gap: 4,
  },
  statValue: {
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '700',
  },
  statLabel: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  errorText: {
    color: colors.destructive,
    fontSize: 14,
  },
  actions: {
    gap: 12,
  },
  primaryAction: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    color: colors.background,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 12,
    textAlign: 'center',
    fontWeight: '600',
  },
  secondaryAction: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface1,
    color: colors.textPrimary,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 12,
    textAlign: 'center',
    fontWeight: '600',
  },
});
