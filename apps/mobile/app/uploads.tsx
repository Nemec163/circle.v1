import { Link, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import { useUploadsList } from '../src/hooks/use-uploads-list';
import {
  getUploadStatusCopy,
  getUploadStatusLabel,
  getUploadStatusTone,
} from '../src/lib/upload-status-ui';

export default function UploadsScreen() {
  const uploadsQuery = useUploadsList();
  const uploads = uploadsQuery.data?.items ?? [];
  const isShowingLocalRecovery = uploadsQuery.isError && uploads.length > 0;

  return (
    <SafeAreaView style={styles.safeArea} testID="screen.uploads">
      <View style={styles.backgroundOrbPrimary} />
      <View style={styles.backgroundOrbSecondary} />
      <ScrollView
        bounces={false}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topRow}>
          <View style={styles.topCopy}>
            <Text style={styles.eyebrow}>Uploads</Text>
            <Text style={styles.title}>Status and recovery</Text>
          </View>
          <Link href="/record" asChild>
            <Pressable
              accessibilityHint="Starts a new recording."
              accessibilityLabel="New circle"
              accessibilityRole="button"
              style={styles.topAction}
              testID="uploads.new-circle"
            >
              <Text style={styles.topActionText}>New circle</Text>
            </Pressable>
          </Link>
        </View>

        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>Every upload stays visible here.</Text>
          <Text style={styles.heroBody}>
            Track uploading, processing, review, published, rejected, or retry
            states without guessing whether your draft disappeared.
          </Text>
          <View style={styles.heroMetaRow}>
            <View style={styles.heroPill}>
              <Text style={styles.heroPillText}>Session-scoped recovery</Text>
            </View>
            <View style={styles.heroPillMuted}>
              <Text style={styles.heroPillMutedText}>
                {uploads.length} saved
              </Text>
            </View>
          </View>
        </View>

        {uploadsQuery.isLoading ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Loading uploads…</Text>
            <Text style={styles.messageBody}>
              Recovering the latest known status for this device and session.
            </Text>
          </View>
        ) : null}

        {uploadsQuery.isError && uploads.length === 0 ? (
          <View style={[styles.messageCard, styles.errorCard]}>
            <Text style={styles.messageTitle}>Could not load uploads</Text>
            <Text style={styles.messageBody}>
              {uploadsQuery.error instanceof Error
                ? uploadsQuery.error.message
                : 'Please retry in a moment.'}
            </Text>
          </View>
        ) : null}

        {isShowingLocalRecovery ? (
          <View style={styles.recoveryCard}>
            <Text style={styles.recoveryTitle}>
              Showing last local recovery
            </Text>
            <Text style={styles.recoveryBody}>
              The network is unavailable, so this list uses the last status
              saved on this device until the API is reachable again.
            </Text>
          </View>
        ) : null}

        {!uploadsQuery.isLoading && uploads.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No uploads yet</Text>
            <Text style={styles.emptyBody}>
              Record a circle and publish it to start the recovery timeline.
            </Text>
            <Link href="/record" asChild>
              <Pressable
                accessibilityLabel="Record your first circle"
                accessibilityRole="button"
                style={styles.primaryButton}
                testID="uploads.record-first"
              >
                <Text style={styles.primaryButtonText}>
                  Record your first circle
                </Text>
              </Pressable>
            </Link>
          </View>
        ) : null}

        <View style={styles.list}>
          {uploads.map((upload, index) => {
            const tone = getUploadStatusTone(
              upload.status,
              upload.moderationStatus,
            );

            return (
              <Link
                href={`/upload/${upload.uploadId}` as Href}
                key={upload.uploadId}
                asChild
              >
                <Pressable
                  accessibilityHint="Opens this upload's live status screen."
                  accessibilityLabel={`Open upload ${index + 1}`}
                  accessibilityRole="button"
                  style={styles.uploadCard}
                  testID={`uploads.card.${index}`}
                >
                  <View style={styles.uploadCardHeader}>
                    <View
                      style={[
                        styles.statusBadge,
                        tone === 'success' && styles.statusBadgeSuccess,
                        tone === 'danger' && styles.statusBadgeDanger,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          tone === 'success' && styles.statusBadgeTextSuccess,
                          tone === 'danger' && styles.statusBadgeTextDanger,
                        ]}
                      >
                        {getUploadStatusLabel(
                          upload.status,
                          upload.moderationStatus,
                        )}
                      </Text>
                    </View>
                    <Text style={styles.uploadUpdatedAt}>
                      {formatUpdatedAt(upload.updatedAt)}
                    </Text>
                  </View>
                  <Text style={styles.uploadCardTitle}>
                    {getUploadStatusCopy(
                      upload.status,
                      upload.failureMessage,
                      upload.moderationStatus,
                    )}
                  </Text>
                  <View style={styles.uploadCardFooter}>
                    <Text style={styles.uploadIdLabel}>{upload.uploadId}</Text>
                    <Text style={styles.openLabel}>Open</Text>
                  </View>
                </Pressable>
              </Link>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function formatUpdatedAt(updatedAt: string) {
  const date = new Date(updatedAt);

  if (Number.isNaN(date.getTime())) {
    return 'Updated recently';
  }

  return `Updated ${date.toLocaleString()}`;
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    gap: 18,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 48,
  },
  backgroundOrbPrimary: {
    position: 'absolute',
    top: -120,
    right: -40,
    height: 280,
    width: 280,
    borderRadius: shape.circleRadius,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  backgroundOrbSecondary: {
    position: 'absolute',
    bottom: 80,
    left: -80,
    height: 220,
    width: 220,
    borderRadius: shape.circleRadius,
    backgroundColor: 'rgba(255,255,255,0.025)',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  topCopy: {
    flex: 1,
    gap: 6,
  },
  eyebrow: {
    color: colors.textSecondary,
    fontSize: 12,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 30,
    fontWeight: '600',
    letterSpacing: -0.5,
  },
  topAction: {
    minHeight: 42,
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topActionText: {
    color: colors.background,
    fontSize: 14,
    fontWeight: '600',
  },
  heroCard: {
    gap: 12,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.glassNav,
    padding: 22,
  },
  heroTitle: {
    color: colors.textPrimary,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
  },
  heroBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  heroPill: {
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.surface1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  heroPillText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  heroPillMuted: {
    borderRadius: shape.buttonRadius,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  heroPillMutedText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  messageCard: {
    gap: 8,
    borderRadius: 24,
    backgroundColor: colors.surface1,
    padding: 18,
  },
  errorCard: {
    borderWidth: 1,
    borderColor: 'rgba(255,107,107,0.24)',
    backgroundColor: 'rgba(255,107,107,0.1)',
  },
  recoveryCard: {
    gap: 8,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: 'rgba(255,255,255,0.03)',
    padding: 18,
  },
  recoveryTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  recoveryBody: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  messageTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
  },
  messageBody: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  emptyCard: {
    gap: 12,
    alignItems: 'flex-start',
    borderRadius: 28,
    backgroundColor: colors.surface1,
    padding: 22,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '600',
  },
  emptyBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  primaryButton: {
    minHeight: 48,
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: colors.background,
    fontSize: 15,
    fontWeight: '600',
  },
  list: {
    gap: 12,
  },
  uploadCard: {
    gap: 14,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    backgroundColor: colors.surface1,
    padding: 18,
  },
  uploadCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  statusBadge: {
    borderRadius: shape.buttonRadius,
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statusBadgeSuccess: {
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  statusBadgeDanger: {
    backgroundColor: 'rgba(255,107,107,0.18)',
  },
  statusBadgeText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  statusBadgeTextSuccess: {
    color: colors.background,
  },
  statusBadgeTextDanger: {
    color: colors.destructive,
  },
  uploadUpdatedAt: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 11,
    textAlign: 'right',
  },
  uploadCardTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    lineHeight: 23,
    fontWeight: '500',
  },
  uploadCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  uploadIdLabel: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 12,
  },
  openLabel: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
});
