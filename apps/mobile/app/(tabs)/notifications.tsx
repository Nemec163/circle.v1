import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { colors, motion, shape, typography } from '@circle/design-tokens';

import { AppButton } from '../../src/components/app-button';
import { AppHeader } from '../../src/components/app-header';
import { getBottomNavContentInset } from '../../src/components/bottom-nav';
import { Icon } from '../../src/components/mobile-chrome';
import { SkeletonBlock } from '../../src/components/mobile-skeleton';
import { useMarkNotificationRead } from '../../src/hooks/use-mark-notification-read';
import { useNotificationsList } from '../../src/hooks/use-notifications-list';
import { useRuntimeConfig } from '../../src/hooks/use-runtime-config';
import { resolveNotificationHref } from '../../src/lib/notification-deep-link';
import { buildNotificationInboxGroups } from '../../src/lib/notification-inbox-ui';

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const configQuery = useRuntimeConfig(true);
  const notificationsEnabled =
    configQuery.data?.features.notificationsEnabled !== false;
  const notificationsQuery = useNotificationsList(notificationsEnabled);
  const markRead = useMarkNotificationRead();
  const inboxItems = notificationsQuery.data?.items ?? [];
  const unreadItems = inboxItems.filter((item) => !item.readAt);
  const inboxGroups = buildNotificationInboxGroups(inboxItems);

  async function handleMarkAllRead() {
    await Promise.all(
      unreadItems.map((item) =>
        markRead.mutateAsync(item.id).catch(() => null),
      ),
    );
  }

  async function handleOpenNotification(
    notificationId: string,
    deepLink: string | null,
  ) {
    const href = resolveNotificationHref(deepLink);

    await markRead.mutateAsync(notificationId).catch(() => null);

    if (href) {
      router.push(href);
    }
  }

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={styles.screen}
      testID="screen.notifications"
    >
      <AppHeader
        mode="large"
        title="Activity"
        trailing={
          unreadItems.length > 0 ? (
            <Pressable
              accessibilityLabel="Mark all notifications read"
              accessibilityRole="button"
              disabled={markRead.isPending}
              onPress={() => void handleMarkAllRead()}
              style={[
                styles.doneButton,
                markRead.isPending && styles.disabledButton,
              ]}
              testID="notifications.mark-all-read"
            >
              <Icon name="done_all" size={22} />
            </Pressable>
          ) : null
        }
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: getBottomNavContentInset(insets.bottom) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {!notificationsEnabled ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Notifications are paused</Text>
            <Text style={styles.messageBody}>
              Activity will return here when notifications are enabled.
            </Text>
            <AppButton
              label="Back to feed"
              onPress={() => router.push('/')}
              style={styles.stateButton}
              variant="primary"
            />
          </View>
        ) : (
          <>
            {notificationsQuery.isLoading ? <NotificationsSkeleton /> : null}

            {notificationsQuery.isError ? (
              <View style={styles.messageCard}>
                <Text style={styles.messageTitle}>Couldn't load activity</Text>
                <Text style={styles.messageBody}>Try again in a moment.</Text>
                <AppButton
                  label="Try again"
                  onPress={() => void notificationsQuery.refetch()}
                  style={styles.stateButton}
                  variant="primary"
                />
              </View>
            ) : null}

            {!notificationsQuery.isLoading &&
            !notificationsQuery.isError &&
            inboxGroups.length === 0 ? (
              <View style={styles.messageCard}>
                <Text style={styles.messageTitle}>Nothing here yet</Text>
                <Text style={styles.messageBody}>
                  Your activity will show up here.
                </Text>
                <AppButton
                  label="Watch feed"
                  onPress={() => router.push('/')}
                  style={styles.stateButton}
                  variant="primary"
                />
              </View>
            ) : null}

            {inboxGroups.map((group) => (
              <View key={group.label} style={styles.group}>
                <Text style={styles.groupLabel}>{group.label}</Text>
                <View style={styles.listGroup}>
                  {group.items.map((item) => (
                    <Pressable
                      accessibilityLabel={item.title}
                      accessibilityRole="button"
                      key={item.id}
                      onPress={() =>
                        void handleOpenNotification(item.id, item.deepLink)
                      }
                      style={({ pressed }) => [
                        styles.notificationRow,
                        pressed && styles.buttonPressed,
                      ]}
                      testID={`notifications.item.${item.id}`}
                    >
                      <View style={styles.notificationIcon}>
                        <Icon
                          color={colors.textPrimary}
                          name={item.readAt ? 'notifications' : 'check_circle'}
                          size={20}
                        />
                      </View>
                      <View style={styles.notificationMain}>
                        <Text style={styles.notificationTitle}>
                          <Text style={styles.notificationBrand}>circle </Text>
                          {item.title}
                        </Text>
                        <Text style={styles.notificationTime}>
                          {formatActivityTime(item.relativeTimeLabel)}
                        </Text>
                      </View>
                      {!item.readAt ? <View style={styles.unreadDot} /> : null}
                      <Icon
                        color={colors.textTertiary}
                        name="chevron_right"
                        size={18}
                      />
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function formatActivityTime(label: string) {
  if (label === 'now' || label === 'Yesterday') {
    return label;
  }

  return `${label} ago`;
}

function NotificationsSkeleton() {
  return (
    <>
      {[
        { key: 'today', rows: 3 },
        { key: 'earlier', rows: 2 },
      ].map((group) => (
        <View key={group.key} style={styles.group}>
          <SkeletonBlock
            height={13}
            style={styles.skeletonGroupLabel}
            width={78}
          />
          {Array.from({ length: group.rows }).map((_, index) => (
            <View
              key={`${group.key}-${index}`}
              style={styles.notificationRow}
              testID={`notifications.skeleton.${group.key}.${index}`}
            >
              <SkeletonBlock borderRadius={20} height={40} width={40} />
              <View style={styles.notificationMain}>
                <SkeletonBlock
                  height={16}
                  width={index === 0 ? '74%' : '62%'}
                />
                <SkeletonBlock
                  height={11}
                  style={styles.skeletonSecondaryLine}
                  width={48}
                />
              </View>
              <SkeletonBlock
                borderRadius={9}
                height={18}
                style={styles.skeletonUnreadDot}
                width={18}
              />
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    gap: 18,
    paddingHorizontal: 0,
    paddingTop: 14,
  },
  doneButton: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    height: 44,
    width: 44,
  },
  group: {
    gap: 8,
  },
  groupLabel: {
    ...typography.footnote,
    color: colors.textSecondary,
    paddingHorizontal: 20,
  },
  skeletonGroupLabel: {
    marginBottom: 8,
    marginHorizontal: 20,
    opacity: 0.68,
  },
  listGroup: {
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 20,
    overflow: 'hidden',
  },
  notificationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomColor: colors.glassBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  notificationIcon: {
    alignItems: 'center',
    backgroundColor: colors.surface2,
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  notificationMain: {
    flex: 1,
    gap: 3,
  },
  notificationTime: {
    ...typography.caption1,
    color: colors.textSecondary,
  },
  notificationTitle: {
    ...typography.subheadline,
    color: colors.textPrimary,
  },
  notificationBrand: {
    ...typography.headline,
  },
  unreadDot: {
    borderRadius: 4,
    backgroundColor: colors.textPrimary,
    height: 8,
    marginTop: 16,
    width: 8,
  },
  skeletonSecondaryLine: {
    opacity: 0.58,
  },
  skeletonUnreadDot: {
    opacity: 0.42,
  },
  messageCard: {
    marginHorizontal: 20,
    gap: 10,
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: shape.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
  },
  messageTitle: {
    ...typography.title3,
    color: colors.textPrimary,
  },
  messageBody: {
    ...typography.subheadline,
    color: colors.textSecondary,
  },
  disabledButton: {
    opacity: 0.6,
  },
  stateButton: {
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  buttonPressed: {
    opacity: 0.72,
    transform: [{ scale: motion.pressScale }],
  },
});
