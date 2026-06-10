import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import { BottomNav } from '../src/components/bottom-nav';
import { Icon, TopNav } from '../src/components/mobile-chrome';
import { SkeletonBlock } from '../src/components/mobile-skeleton';
import { useMarkNotificationRead } from '../src/hooks/use-mark-notification-read';
import { useNotificationsList } from '../src/hooks/use-notifications-list';
import { useRuntimeConfig } from '../src/hooks/use-runtime-config';
import { resolveNotificationHref } from '../src/lib/notification-deep-link';
import { buildNotificationInboxGroups } from '../src/lib/notification-inbox-ui';

export default function NotificationsScreen() {
  const router = useRouter();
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
      <TopNav
        left={
          <Pressable
            accessibilityLabel="Back to feed"
            accessibilityRole="button"
            onPress={() => router.replace('/')}
            style={({ pressed }) => [
              styles.doneButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Icon name="arrow_back" size={28} />
          </Pressable>
        }
        right={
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
        title="Activity"
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {!notificationsEnabled ? (
          <View style={styles.messageCard}>
            <Text style={styles.messageTitle}>Notifications are paused</Text>
          </View>
        ) : (
          <>
            {notificationsQuery.isLoading ? <NotificationsSkeleton /> : null}

            {notificationsQuery.isError ? (
              <View style={styles.messageCard}>
                <Text style={styles.messageTitle}>Couldn't load activity</Text>
                <Text style={styles.messageBody}>Try again in a moment.</Text>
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
              </View>
            ) : null}

            {inboxGroups.map((group) => (
              <View key={group.label} style={styles.group}>
                <Text style={styles.groupLabel}>{group.label}</Text>
                {group.items.map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() =>
                      void handleOpenNotification(item.id, item.deepLink)
                    }
                    style={({ pressed }) => [
                      styles.notificationCard,
                      !item.readAt && styles.notificationCardUnread,
                      pressed && styles.buttonPressed,
                    ]}
                    testID={`notifications.item.${item.id}`}
                  >
                    <View style={styles.notificationThumb}>
                      <Icon color={colors.background} name="check" size={22} />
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
                  </Pressable>
                ))}
              </View>
            ))}
          </>
        )}
      </ScrollView>
      <BottomNav />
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
              style={styles.notificationCard}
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
                borderRadius={4}
                height={8}
                style={styles.skeletonUnreadDot}
                width={8}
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
    paddingBottom: shape.tabBarHeight + 28,
  },
  doneButton: {
    alignItems: 'center',
    borderRadius: shape.buttonRadius,
    justifyContent: 'center',
    height: 36,
    width: 36,
  },
  doneButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  pushCard: {
    display: 'none',
    gap: 12,
    borderRadius: 28,
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
  },
  sectionEyebrow: {
    color: colors.textSecondary,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  pushTitle: {
    color: colors.textPrimary,
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  pushBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  pushMeta: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  pushButton: {
    alignSelf: 'flex-start',
    borderRadius: shape.buttonRadius,
    backgroundColor: colors.textPrimary,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  pushButtonText: {
    color: colors.background,
    fontSize: 14,
    fontWeight: '700',
  },
  summaryRow: {
    display: 'none',
    flexDirection: 'row',
    gap: 10,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
    padding: 18,
  },
  summaryValue: {
    color: colors.textPrimary,
    fontSize: 30,
    fontWeight: '700',
  },
  group: {
    gap: 0,
  },
  groupLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.6,
    paddingBottom: 8,
    paddingHorizontal: 20,
    textTransform: 'uppercase',
  },
  skeletonGroupLabel: {
    marginBottom: 8,
    marginHorizontal: 20,
    opacity: 0.68,
  },
  notificationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'transparent',
    borderRadius: 0,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  notificationCardUnread: {
    backgroundColor: 'rgba(255,255,255,0.02)',
  },
  notificationThumb: {
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  notificationThumbText: {
    color: colors.background,
    fontSize: 18,
    fontWeight: '700',
  },
  notificationMain: {
    flex: 1,
    gap: 3,
  },
  notificationTime: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  notificationTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '400',
    lineHeight: 20,
  },
  notificationBrand: {
    fontWeight: '700',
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
    borderRadius: 28,
    backgroundColor: colors.surface1,
    borderColor: colors.glassBorder,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
  },
  messageTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600',
  },
  messageBody: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  disabledButton: {
    opacity: 0.6,
  },
  buttonPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },
});
