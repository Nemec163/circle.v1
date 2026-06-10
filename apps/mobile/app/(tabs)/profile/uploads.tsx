import { Link, type Href } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { colors, motion, shape, typography } from '@circle/design-tokens';

import { AppButton } from '../../../src/components/app-button';
import { AppHeader } from '../../../src/components/app-header';
import { getBottomNavContentInset } from '../../../src/components/bottom-nav';
import { Icon } from '../../../src/components/mobile-chrome';
import { SkeletonBlock } from '../../../src/components/mobile-skeleton';
import { useUploadsList } from '../../../src/hooks/use-uploads-list';
import {
  getUploadStatusCopy,
  getUploadStatusLabel,
  getUploadStatusTone,
} from '../../../src/lib/upload-status-ui';

export default function UploadsScreen() {
  const insets = useSafeAreaInsets();
  const uploadsQuery = useUploadsList();
  const uploads = uploadsQuery.data?.items ?? [];
  const isShowingLocalRecovery = uploadsQuery.isError && uploads.length > 0;

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={styles.safeArea}
      testID="screen.uploads"
    >
      <AppHeader
        leadingAccessibilityLabel="Back"
        leadingTestID="uploads.back"
        mode="toolbar"
        title="Your uploads"
        trailing={
          <Link href="/record" asChild>
            <AppButton
              label="New"
              size="compact"
              style={styles.topAction}
              testID="uploads.new-circle"
              variant="primary"
            />
          </Link>
        }
      />
      <ScrollView
        bounces={false}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: getBottomNavContentInset(insets.bottom) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {uploadsQuery.isLoading ? <UploadsSkeleton /> : null}

        {uploadsQuery.isError && uploads.length === 0 ? (
          <View style={[styles.messageCard, styles.errorCard]}>
            <Text style={styles.messageTitle}>Could not load uploads</Text>
            <Text style={styles.messageBody}>
              {uploadsQuery.error instanceof Error
                ? uploadsQuery.error.message
                : 'Please retry in a moment.'}
            </Text>
            <AppButton
              label="Try again"
              onPress={() => void uploadsQuery.refetch()}
              style={styles.stateButton}
              variant="primary"
            />
          </View>
        ) : null}

        {isShowingLocalRecovery ? (
          <View style={styles.recoveryCard}>
            <Text style={styles.sectionHeader}>Recovery</Text>
            <Text style={styles.recoveryBody}>
              Showing the last saved status while you're offline.
            </Text>
          </View>
        ) : null}

        {!uploadsQuery.isLoading &&
        !uploadsQuery.isError &&
        uploads.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No uploads yet</Text>
            <Text style={styles.emptyBody}>
              Record your first circle to see it here.
            </Text>
            <Link href="/record" asChild>
              <AppButton
                label="Record"
                style={styles.stateButton}
                testID="uploads.record-first"
                variant="primary"
              />
            </Link>
          </View>
        ) : null}

        {uploads.length > 0 ? (
          <View style={styles.list}>
            <Text style={styles.sectionHeader}>Recent Uploads</Text>
            <View style={styles.listGroup}>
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
                      style={({ pressed }) => [
                        styles.uploadRow,
                        pressed && styles.buttonPressed,
                      ]}
                      testID={`uploads.card.${index}`}
                    >
                      <View
                        style={[
                          styles.rowIcon,
                          tone === 'danger' && styles.rowIconDanger,
                        ]}
                      >
                        <Icon
                          color={
                            tone === 'danger'
                              ? colors.destructive
                              : colors.textPrimary
                          }
                          name={getUploadToneIcon(tone)}
                          size={20}
                        />
                      </View>
                      <View style={styles.rowMain}>
                        <Text style={styles.rowTitle}>
                          {getUploadStatusLabel(
                            upload.status,
                            upload.moderationStatus,
                          )}
                        </Text>
                        <Text numberOfLines={2} style={styles.rowBody}>
                          {getUploadStatusCopy(
                            upload.status,
                            upload.failureMessage,
                            upload.moderationStatus,
                          )}
                        </Text>
                        <Text style={styles.rowMeta}>
                          {formatUpdatedAt(upload.updatedAt)}
                        </Text>
                      </View>
                      <Icon
                        color={colors.textTertiary}
                        name="chevron_right"
                        size={18}
                      />
                    </Pressable>
                  </Link>
                );
              })}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function UploadsSkeleton() {
  return (
    <View style={styles.list} testID="uploads.skeleton">
      <SkeletonBlock height={13} width={108} />
      <View style={styles.listGroup}>
        {Array.from({ length: 3 }).map((_, index) => (
          <View key={index} style={styles.uploadRow}>
            <SkeletonBlock borderRadius={18} height={36} width={36} />
            <View style={styles.rowMain}>
              <SkeletonBlock height={18} width={index === 2 ? 82 : 108} />
              <SkeletonBlock
                height={16}
                style={styles.skeletonSecondaryLine}
                width={index === 1 ? '74%' : '88%'}
              />
              <SkeletonBlock height={11} width={112} />
            </View>
            <SkeletonBlock borderRadius={9} height={18} width={18} />
          </View>
        ))}
      </View>
    </View>
  );
}

function formatUpdatedAt(updatedAt: string) {
  const date = new Date(updatedAt);

  if (Number.isNaN(date.getTime())) {
    return 'Updated recently';
  }

  return `Updated ${date.toLocaleString()}`;
}

function getUploadToneIcon(tone: ReturnType<typeof getUploadStatusTone>) {
  switch (tone) {
    case 'success':
      return 'check_circle';
    case 'danger':
      return 'help_outline';
    default:
      return 'hourglass_empty';
  }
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
  },
  topAction: {
    minWidth: 72,
  },
  messageCard: {
    gap: 8,
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
  },
  errorCard: {
    borderColor: colors.destructive,
  },
  recoveryCard: {
    gap: 8,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    backgroundColor: colors.surface1,
    padding: 18,
  },
  recoveryBody: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
  messageTitle: {
    ...typography.title3,
    color: colors.textPrimary,
  },
  messageBody: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
  emptyCard: {
    gap: 12,
    alignItems: 'flex-start',
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
  },
  emptyTitle: {
    ...typography.title3,
    color: colors.textPrimary,
  },
  emptyBody: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
  stateButton: {
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  list: {
    gap: 8,
  },
  sectionHeader: {
    ...typography.footnote,
    color: colors.textSecondary,
    paddingHorizontal: 4,
  },
  listGroup: {
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  uploadRow: {
    alignItems: 'center',
    backgroundColor: colors.surface1,
    borderBottomColor: colors.glassBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowIcon: {
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  rowIconDanger: {
    borderColor: colors.destructive,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowMain: {
    flex: 1,
    gap: 3,
  },
  rowTitle: {
    ...typography.body,
    color: colors.textPrimary,
  },
  rowBody: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
  rowMeta: {
    ...typography.caption1,
    color: colors.textSecondary,
  },
  skeletonSecondaryLine: {
    opacity: 0.58,
  },
  buttonPressed: {
    opacity: 0.72,
    transform: [{ scale: motion.pressScale }],
  },
});
