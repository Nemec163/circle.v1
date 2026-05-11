import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, shape } from '@circle/design-tokens';

import { BottomNav } from '../src/components/bottom-nav';
import { Icon, TopNav } from '../src/components/mobile-chrome';
import { useMarkNotificationRead } from '../src/hooks/use-mark-notification-read';
import { useNotificationsList } from '../src/hooks/use-notifications-list';
import { useRegisterPushToken } from '../src/hooks/use-register-push-token';
import { useRuntimeConfig } from '../src/hooks/use-runtime-config';
import { resolveNotificationHref } from '../src/lib/notification-deep-link';
import {
  buildNotificationInboxGroups,
  getNotificationInboxSummary,
} from '../src/lib/notification-inbox-ui';
import {
  arePushNotificationsDisabled,
  getPushNotificationsDisabledMessage,
} from '../src/lib/push-notifications-config';

export default function NotificationsScreen() {
  const router = useRouter();
  const configQuery = useRuntimeConfig(true);
  const notificationsEnabled =
    configQuery.data?.features.notificationsEnabled !== false;
  const pushDisabled = arePushNotificationsDisabled();
  const notificationsQuery = useNotificationsList(notificationsEnabled);
  const markRead = useMarkNotificationRead();
  const registerPushToken = useRegisterPushToken();
  const inboxItems = notificationsQuery.data?.items ?? [];
  const unreadItems = inboxItems.filter((item) => !item.readAt);
  const inboxGroups = buildNotificationInboxGroups(inboxItems);
  const summary = getNotificationInboxSummary(inboxItems);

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
            <Text style={styles.messageBody}>
              Circle is running with inbox notifications turned off right now.
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.pushCard}>
              <Text style={styles.sectionEyebrow}>Push updates</Text>
              <Text style={styles.pushTitle}>
                {registerPushToken.data?.status === 'registered'
                  ? 'Push updates are on'
                  : pushDisabled
                    ? 'Push updates are off'
                    : 'Turn on device alerts'}
              </Text>
              <Text style={styles.pushBody}>
                {registerPushToken.data?.message ??
                  (pushDisabled
                    ? getPushNotificationsDisabledMessage()
                    : 'Ask only after the user sees the value. This registers the current device for upload updates after they allow notifications.')}
              </Text>
              {registerPushToken.data?.status === 'registered' ? (
                <Text style={styles.pushMeta}>
                  Registered for this Circle profile.
                </Text>
              ) : pushDisabled ? (
                <Text style={styles.pushMeta}>
                  Re-enable push only after moving off a personal Apple team.
                </Text>
              ) : (
                <Pressable
                  disabled={registerPushToken.isPending}
                  onPress={() => void registerPushToken.mutateAsync()}
                  style={({ pressed }) => [
                    styles.pushButton,
                    registerPushToken.isPending && styles.disabledButton,
                    pressed && styles.buttonPressed,
                  ]}
                  testID="notifications.enable-push"
                >
                  <Text style={styles.pushButtonText}>
                    {registerPushToken.isPending
                      ? 'Enabling push...'
                      : 'Enable push updates'}
                  </Text>
                </Pressable>
              )}
            </View>

            <View style={styles.summaryRow}>
              <View style={styles.summaryCard}>
                <Text style={styles.sectionEyebrow}>Unread</Text>
                <Text style={styles.summaryValue}>{summary.unreadCount}</Text>
              </View>
              <View style={styles.summaryCard}>
                <Text style={styles.sectionEyebrow}>Total</Text>
                <Text style={styles.summaryValue}>{summary.totalCount}</Text>
              </View>
            </View>

            {notificationsQuery.isLoading ? (
              <View style={styles.messageCard}>
                <Text style={styles.messageTitle}>Loading your inbox</Text>
                <Text style={styles.messageBody}>
                  Pulling the latest upload and moderation updates for this
                  session.
                </Text>
              </View>
            ) : null}

            {notificationsQuery.isError ? (
              <View style={styles.messageCard}>
                <Text style={styles.messageTitle}>Inbox is unavailable</Text>
                <Text style={styles.messageBody}>
                  Circle could not load notifications right now. Try again in a
                  moment.
                </Text>
              </View>
            ) : null}

            {!notificationsQuery.isLoading &&
            !notificationsQuery.isError &&
            inboxGroups.length === 0 ? (
              <View style={styles.messageCard}>
                <Text style={styles.messageTitle}>No notifications yet</Text>
                <Text style={styles.messageBody}>
                  Upload status, moderation changes, and Circle updates will
                  land here clearly.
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
