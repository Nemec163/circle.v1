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
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import { BottomNav } from '../src/components/bottom-nav';
import { Icon, TopNav } from '../src/components/mobile-chrome';
import { useUploadsList } from '../src/hooks/use-uploads-list';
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
} from '../src/lib/profile-presentation';
import { getUploadStatusLabel } from '../src/lib/upload-status-ui';
import { useMobileShellStore } from '../src/store/mobile-shell-store';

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

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={styles.screen}
      testID="screen.profile"
    >
      <TopNav
        left={
          <Pressable
            accessibilityLabel="Back to feed"
            accessibilityRole="button"
            onPress={() => router.replace('/')}
            style={({ pressed }) => [
              styles.iconButton,
              pressed && styles.iconButtonPressed,
            ]}
          >
            <Icon name="arrow_back" size={28} />
          </Pressable>
        }
        right={
          <Pressable
            accessibilityLabel="Open settings"
            accessibilityRole="button"
            onPress={() => router.push('/settings')}
            style={({ pressed }) => [
              styles.iconButton,
              pressed && styles.iconButtonPressed,
            ]}
            testID="profile.open-settings"
          >
            <Icon name="settings" size={26} />
          </Pressable>
        }
        title="you"
      />
      <ScrollView
        contentContainerStyle={styles.content}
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
          <Pressable
            onPress={() => router.push(primaryHref)}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.buttonPressed,
            ]}
            testID="profile.primary-action"
          >
            <Text style={styles.primaryButtonText}>
              {getProfilePrimaryActionLabel(currentSession)}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/record')}
            style={({ pressed }) => [
              styles.ghostButton,
              pressed && styles.buttonPressed,
            ]}
            testID="profile.new-circle"
          >
            <Text style={styles.ghostButtonText}>New</Text>
          </Pressable>
        </View>

        <View style={styles.linkRow}>
          <QuickLink
            label="Notifications"
            onPress={() => router.push('/notifications')}
          />
          <QuickLink label="Search" onPress={() => router.push('/search')} />
          <QuickLink
            label="Settings"
            onPress={() => router.push('/settings')}
          />
          {!sessionUser ? (
            <QuickLink label="Auth" onPress={() => router.push('/auth')} />
          ) : null}
        </View>

        {isShowingLocalRecovery ? (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>
              Showing last known local status
            </Text>
            <Text style={styles.noticeCopy}>
              This device kept your latest upload states while the network
              reconnects.
            </Text>
          </View>
        ) : null}

        <View style={styles.tabs}>
          {PROFILE_TABS.map((item) => {
            const active = item.key === tab;

            return (
              <Pressable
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
            <Text style={styles.messageTitle}>Loading your circles</Text>
            <Text style={styles.messageBody}>
              Pulling the latest upload and moderation states for this session.
            </Text>
          </View>
        ) : null}

        {uploadsQuery.isError && uploads.length === 0 ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Could not load uploads</Text>
            <Text style={styles.messageBody}>
              {uploadsQuery.error instanceof Error
                ? uploadsQuery.error.message
                : 'Please retry in a moment.'}
            </Text>
          </View>
        ) : null}

        {!uploadsQuery.isLoading && visibleUploads.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyVisual}>
              <View style={styles.emptyVisualRing} />
              <View style={styles.emptyVisualCore}>
                <Text style={styles.emptyVisualText}>◎</Text>
              </View>
            </View>
            <Text style={styles.emptyTitle}>{emptyState.title}</Text>
            <Text style={styles.emptyCopy}>{emptyState.body}</Text>
          </View>
        ) : null}

        {visibleUploads.length > 0 ? (
          <View style={styles.grid}>
            {visibleUploads.map((upload) => {
              const tone = getProfileTileTone(upload);

              return (
                <Pressable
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
      <BottomNav />
    </SafeAreaView>
  );
}

function QuickLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.quickLink,
        pressed && styles.buttonPressed,
      ]}
      testID={`profile.quick-link.${label.toLowerCase().replaceAll(' ', '-')}`}
    >
      <Text style={styles.quickLinkText}>{label}</Text>
    </Pressable>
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
    paddingBottom: shape.tabBarHeight + 28,
  },
  iconButton: {
    alignItems: 'center',
    borderRadius: shape.pillRadius,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  iconButtonPressed: {
    opacity: 0.7,
    transform: [{ scale: 0.96 }],
  },
  iconButtonText: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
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
    shadowColor: '#000',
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
    color: colors.textPrimary,
    fontSize: 32,
    fontWeight: '600',
  },
  heroCopy: {
    alignItems: 'center',
    gap: 4,
  },
  heroName: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  heroHandle: {
    color: colors.textSecondary,
    fontSize: 13,
    letterSpacing: 0.3,
  },
  heroBio: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 21,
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
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600',
  },
  statLabel: {
    color: colors.textSecondary,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryButton: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
    height: 44,
  },
  primaryButtonText: {
    color: colors.background,
    fontSize: 14,
    fontWeight: '700',
  },
  ghostButton: {
    alignItems: 'center',
    backgroundColor: colors.glassChip,
    borderColor: colors.glassBorder,
    borderRadius: shape.buttonRadius,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 16,
    height: 44,
  },
  ghostButtonText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  buttonPressed: {
    opacity: 0.74,
    transform: [{ scale: 0.98 }],
  },
  linkRow: {
    display: 'none',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  quickLink: {
    borderColor: colors.glassBorder,
    borderRadius: shape.buttonRadius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.surface1,
  },
  quickLinkText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  noticeCard: {
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
    padding: 18,
  },
  noticeTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  noticeCopy: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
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
    backgroundColor: 'transparent',
    borderBottomColor: 'transparent',
    borderBottomWidth: 1.5,
    gap: 4,
    minHeight: 44,
    justifyContent: 'center',
    flexDirection: 'row',
    paddingHorizontal: 0,
  },
  tabButtonActive: {
    borderBottomColor: colors.textPrimary,
    backgroundColor: 'transparent',
  },
  tabIcon: {
    color: colors.textSecondary,
    fontSize: 16,
    fontWeight: '700',
  },
  tabText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  tabTextActive: {
    color: colors.textPrimary,
  },
  messageCard: {
    alignItems: 'center',
    backgroundColor: colors.surface1,
    borderRadius: 28,
    gap: 10,
    padding: 22,
  },
  messageTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
  },
  messageBody: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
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
    borderColor: 'rgba(255,255,255,0.08)',
  },
  emptyVisualCore: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderColor: colors.glassBorderStrong,
    borderRadius: 38,
    borderStyle: 'dashed',
    borderWidth: StyleSheet.hairlineWidth,
    height: 76,
    justifyContent: 'center',
    width: 76,
  },
  emptyVisualText: {
    color: colors.textSecondary,
    fontSize: 26,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyCopy: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    maxWidth: 300,
    textAlign: 'center',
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
    borderColor: 'rgba(255,107,107,0.32)',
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
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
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
    backgroundColor: 'rgba(9,9,11,0.72)',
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
    color: colors.textPrimary,
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  tileLabelMuted: {
    color: colors.textSecondary,
  },
  tileLabelDanger: {
    color: colors.destructive,
  },
});
