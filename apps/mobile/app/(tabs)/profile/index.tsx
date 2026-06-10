import { useState } from 'react';
import { type Href, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { colors, motion, shape, typography } from '@circle/design-tokens';

import { AppButton } from '../../../src/components/app-button';
import { AppHeader } from '../../../src/components/app-header';
import { getBottomNavContentInset } from '../../../src/components/bottom-nav';
import { Icon } from '../../../src/components/mobile-chrome';
import { useUploadsList } from '../../../src/hooks/use-uploads-list';
import {
  formatProfileHandle,
  formatProfileJoinedLabel,
  getProfileBio,
  getProfileDisplayName,
  getProfileEmptyState,
  getProfilePrimaryActionLabel,
  getProfileStats,
  getProfileTileTone,
  getProfileUploadsForTab,
  type ProfileTab,
} from '../../../src/lib/profile-presentation';
import { getUploadStatusLabel } from '../../../src/lib/upload-status-ui';
import { useMobileShellStore } from '../../../src/store/mobile-shell-store';

const PROFILE_TABS: ReadonlyArray<{
  icon: string;
  key: ProfileTab;
  label: string;
}> = [
  { key: 'circles', label: 'Circles', icon: 'grid_view' },
  { key: 'pending', label: 'Pending', icon: 'hourglass_empty' },
  { key: 'published', label: 'Published', icon: 'check_circle' },
];

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const currentSession = useMobileShellStore((state) => state.currentSession);
  const uploadsQuery = useUploadsList();
  const [tab, setTab] = useState<ProfileTab>('circles');

  const sessionUser = currentSession?.user ?? null;
  const uploads = uploadsQuery.data?.items ?? [];
  const visibleUploads = getProfileUploadsForTab(uploads, tab);
  const stats = getProfileStats(uploads);
  const isShowingLocalRecovery = uploadsQuery.isError && uploads.length > 0;
  const tileSize = Math.max(96, Math.floor((width - 60) / 3));
  const displayName = getProfileDisplayName(currentSession);
  const handle = formatProfileHandle(sessionUser?.displayName);
  const joinedLabel = formatProfileJoinedLabel(currentSession?.createdAt);
  const heroMark = displayName.trim().charAt(0).toUpperCase() || 'C';
  const emptyState = getProfileEmptyState(tab, currentSession);
  const primaryHref = (sessionUser ? '/record' : '/auth') as Href;
  const emptyActionHref = (
    tab === 'pending' && sessionUser ? '/profile/uploads' : primaryHref
  ) as Href;

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={styles.screen}
      testID="screen.profile"
    >
      <AppHeader
        mode="large"
        title="You"
        trailing={
          <Pressable
            accessibilityLabel="Open settings"
            accessibilityRole="button"
            onPress={() => router.push('/profile/settings')}
            style={({ pressed }) => [
              styles.iconButton,
              pressed && styles.iconButtonPressed,
            ]}
            testID="profile.open-settings"
          >
            <Icon name="settings" size={26} />
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: getBottomNavContentInset(insets.bottom) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.avatarOuterRing}>
            <View style={styles.avatarMiddleRing}>
              <View style={styles.avatarShell}>
                {sessionUser?.avatarUrl ? (
                  <Image
                    source={{ uri: sessionUser.avatarUrl }}
                    style={styles.avatarImage}
                  />
                ) : (
                  <Text style={styles.avatarText}>{heroMark}</Text>
                )}
              </View>
            </View>
          </View>
          <View style={styles.heroCopy}>
            <Text style={styles.heroName}>{displayName}</Text>
            <Text style={styles.heroHandle}>
              {sessionUser ? `${handle} . ${joinedLabel}` : 'sign-in required'}
            </Text>
          </View>
          <Text style={styles.heroBio}>{getProfileBio(currentSession)}</Text>
        </View>

        <View style={styles.statsRow}>
          {stats.map((stat) => (
            <View key={stat.label} style={styles.statCard}>
              <Text style={styles.statValue}>{stat.value}</Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.actionRow}>
          <AppButton
            label={getProfilePrimaryActionLabel(currentSession)}
            onPress={() => router.push(primaryHref)}
            style={styles.actionButton}
            testID="profile.primary-action"
            variant="primary"
          />
          <AppButton
            label="Uploads"
            onPress={() => router.push('/profile/uploads')}
            style={styles.actionButton}
            surface="solid"
            testID="profile.uploads"
            variant="secondary"
          />
        </View>

        {isShowingLocalRecovery ? (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeCopy}>
              You're offline. Showing your last saved state.
            </Text>
          </View>
        ) : null}

        <View style={styles.tabs}>
          {PROFILE_TABS.map((item) => {
            const active = item.key === tab;

            return (
              <Pressable
                accessibilityLabel={`Show ${item.label.toLowerCase()} uploads`}
                accessibilityRole="button"
                key={item.key}
                onPress={() => setTab(item.key)}
                style={[styles.tabButton, active && styles.tabButtonActive]}
                testID={`profile.tab.${item.key}`}
              >
                <Icon
                  color={active ? colors.textPrimary : colors.textSecondary}
                  name={item.icon}
                  size={17}
                />
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {uploadsQuery.isLoading && uploads.length === 0 ? (
          <View style={styles.messageCard}>
            <ActivityIndicator color={colors.textPrimary} />
          </View>
        ) : null}

        {uploadsQuery.isError && uploads.length === 0 ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Couldn't load</Text>
            <Text style={styles.messageBody}>Try again in a moment.</Text>
            <AppButton
              label="Try again"
              onPress={() => void uploadsQuery.refetch()}
              style={styles.stateButton}
              variant="primary"
            />
          </View>
        ) : null}

        {!uploadsQuery.isLoading &&
        !uploadsQuery.isError &&
        visibleUploads.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyVisual}>
              <View style={styles.emptyVisualRing} />
              <View style={styles.emptyVisualCore}>
                <Icon color={colors.textSecondary} name="video" size={28} />
              </View>
            </View>
            <Text style={styles.emptyTitle}>{emptyState.title}</Text>
            <Text style={styles.emptyCopy}>{emptyState.body}</Text>
            <AppButton
              label={emptyState.cta}
              onPress={() => router.push(emptyActionHref)}
              style={styles.stateButton}
              variant="primary"
            />
          </View>
        ) : null}

        {visibleUploads.length > 0 ? (
          <View style={styles.grid}>
            {visibleUploads.map((upload) => {
              const tone = getProfileTileTone(upload);

              return (
                <Pressable
                  accessibilityLabel={`Open upload ${getUploadStatusLabel(
                    upload.status,
                    upload.moderationStatus,
                  )}`}
                  accessibilityRole="button"
                  key={upload.uploadId}
                  onPress={() =>
                    router.push(`/upload/${upload.uploadId}` as Href)
                  }
                  style={[
                    styles.gridTile,
                    { height: tileSize, width: tileSize },
                    tone === 'danger' && styles.gridTileDanger,
                  ]}
                  testID={`profile.upload.${upload.uploadId}`}
                >
                  {upload.posterUrl ? (
                    <Image
                      source={{ uri: upload.posterUrl }}
                      style={styles.gridImage}
                    />
                  ) : (
                    <View style={styles.gridFallback}>
                      <Text style={styles.gridFallbackText}>
                        {getUploadStatusLabel(
                          upload.status,
                          upload.moderationStatus,
                        )}
                      </Text>
                    </View>
                  )}
                  <View style={styles.tileOverlay}>
                    <View
                      style={[
                        styles.tileDot,
                        tone === 'default' && styles.tileDotDefault,
                        tone === 'muted' && styles.tileDotMuted,
                        tone === 'danger' && styles.tileDotDanger,
                      ]}
                    />
                    <Text
                      style={[
                        styles.tileLabel,
                        tone === 'muted' && styles.tileLabelMuted,
                        tone === 'danger' && styles.tileLabelDanger,
                      ]}
                    >
                      {getUploadStatusLabel(
                        upload.status,
                        upload.moderationStatus,
                      )}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  iconButton: {
    alignItems: 'center',
    borderRadius: shape.pillRadius,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  iconButtonPressed: {
    opacity: 0.7,
    transform: [{ scale: motion.pressScale }],
  },
  hero: {
    alignItems: 'center',
    gap: 14,
    paddingTop: 0,
  },
  avatarOuterRing: {
    alignItems: 'center',
    borderRadius: 48,
    height: 96,
    justifyContent: 'center',
    width: 96,
  },
  avatarMiddleRing: {
    alignItems: 'center',
    borderRadius: 48,
    height: 96,
    justifyContent: 'center',
    width: 96,
  },
  avatarShell: {
    alignItems: 'center',
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorderStrong,
    borderRadius: 48,
    borderWidth: StyleSheet.hairlineWidth,
    height: 96,
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: colors.backgroundMedia,
    shadowOffset: { height: 12, width: 0 },
    shadowOpacity: 0.34,
    shadowRadius: 28,
    width: 96,
  },
  avatarImage: {
    height: '100%',
    width: '100%',
  },
  avatarText: {
    ...typography.title1,
    color: colors.textPrimary,
  },
  heroCopy: {
    alignItems: 'center',
    gap: 4,
  },
  heroName: {
    ...typography.title2,
    color: colors.textPrimary,
    letterSpacing: -0.3,
  },
  heroHandle: {
    ...typography.footnote,
    color: colors.textSecondary,
    letterSpacing: 0.3,
  },
  heroBio: {
    ...typography.subheadline,
    color: colors.textPrimary,
    maxWidth: 300,
    opacity: 0.92,
    textAlign: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 28,
    justifyContent: 'center',
    paddingBottom: 2,
    paddingTop: 0,
  },
  statCard: {
    alignItems: 'center',
    gap: 4,
    minWidth: 74,
    paddingVertical: 0,
  },
  statValue: {
    ...typography.title3,
    color: colors.textPrimary,
  },
  statLabel: {
    ...typography.caption2,
    color: colors.textSecondary,
    letterSpacing: 0.8,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    flex: 1,
    height: 44,
  },
  buttonPressed: {
    opacity: 0.74,
    transform: [{ scale: motion.pressScale }],
  },
  noticeCard: {
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
    padding: 18,
  },
  noticeCopy: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  tabs: {
    flexDirection: 'row',
    gap: 18,
    borderBottomColor: colors.glassBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingTop: 2,
  },
  tabButton: {
    alignItems: 'center',
    borderBottomColor: colors.background,
    borderBottomWidth: 1.5,
    gap: 4,
    minHeight: 44,
    justifyContent: 'center',
    flexDirection: 'row',
    paddingHorizontal: 0,
  },
  tabButtonActive: {
    borderBottomColor: colors.textPrimary,
  },
  tabText: {
    ...typography.footnote,
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.textPrimary,
  },
  messageCard: {
    alignItems: 'center',
    backgroundColor: colors.surface1,
    borderRadius: shape.radiusCard,
    gap: 10,
    padding: 22,
  },
  messageTitle: {
    ...typography.title3,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  messageBody: {
    ...typography.subheadline,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyState: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  emptyVisual: {
    alignItems: 'center',
    height: 100,
    justifyContent: 'center',
    width: 100,
  },
  emptyVisualRing: {
    position: 'absolute',
    height: 100,
    width: 100,
    borderRadius: 50,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  emptyVisualCore: {
    alignItems: 'center',
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorderStrong,
    borderRadius: 38,
    borderStyle: 'dashed',
    borderWidth: StyleSheet.hairlineWidth,
    height: 76,
    justifyContent: 'center',
    width: 76,
  },
  emptyTitle: {
    ...typography.title3,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptyCopy: {
    ...typography.subheadline,
    color: colors.textSecondary,
    maxWidth: 300,
    textAlign: 'center',
  },
  stateButton: {
    alignSelf: 'center',
    marginTop: 4,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 12,
  },
  gridTile: {
    backgroundColor: colors.surface1,
    borderRadius: shape.circleRadius,
    overflow: 'hidden',
    position: 'relative',
  },
  gridTileDanger: {
    borderColor: colors.destructive,
    borderWidth: 1,
  },
  gridImage: {
    height: '100%',
    width: '100%',
  },
  gridFallback: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.surface2,
    justifyContent: 'center',
    padding: 14,
  },
  gridFallbackText: {
    ...typography.subheadline,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  tileOverlay: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.backdropScrim,
    borderColor: colors.glassBorder,
    borderRadius: shape.buttonRadius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tileDot: {
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  tileDotDefault: {
    backgroundColor: colors.textPrimary,
  },
  tileDotMuted: {
    backgroundColor: colors.textSecondary,
  },
  tileDotDanger: {
    backgroundColor: colors.destructive,
  },
  tileLabel: {
    ...typography.caption2,
    color: colors.textPrimary,
    flex: 1,
    letterSpacing: 0.3,
  },
  tileLabelMuted: {
    color: colors.textSecondary,
  },
  tileLabelDanger: {
    color: colors.destructive,
  },
});
