import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@circle/design-tokens';

import { ScreenShell } from '../src/components/screen-shell';
import { useMarkNotificationRead } from '../src/hooks/use-mark-notification-read';
import { useNotificationsList } from '../src/hooks/use-notifications-list';
import { useRegisterPushToken } from '../src/hooks/use-register-push-token';
import { useRuntimeConfig } from '../src/hooks/use-runtime-config';
import { resolveNotificationHref } from '../src/lib/notification-deep-link';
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

  function renderInboxContent() {
    if (notificationsQuery.isLoading) {
      return (
        <View style={styles.card}>
          <Text style={styles.title}>Loading your inbox</Text>
          <Text style={styles.body}>
            Pulling the latest status updates for this session now.
          </Text>
        </View>
      );
    }

    if (notificationsQuery.isError) {
      return (
        <View style={styles.card}>
          <Text style={styles.title}>Inbox is unavailable</Text>
          <Text style={styles.body}>
            Circle could not load notifications right now. Try again in a
            moment.
          </Text>
        </View>
      );
    }

    if (notificationsQuery.data?.items.length) {
      return (
        <>
          <View style={styles.summaryCard}>
            <Text style={styles.label}>Unread</Text>
            <Text style={styles.summaryValue}>
              {notificationsQuery.data.unreadCount}
            </Text>
          </View>
          {notificationsQuery.data.items.map((item) => (
            <Pressable
              key={item.id}
              onPress={() =>
                void handleOpenNotification(item.id, item.deepLink)
              }
              style={[
                styles.card,
                item.readAt ? styles.cardRead : styles.cardUnread,
              ]}
            >
              <Text style={styles.label}>
                {getNotificationTypeLabel(item.type)}
              </Text>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.body}>{item.body}</Text>
              <Text style={styles.meta}>
                {item.deepLink ? 'Open update' : 'No linked destination'}
              </Text>
            </Pressable>
          ))}
        </>
      );
    }

    return (
      <View style={styles.card}>
        <Text style={styles.title}>No notifications yet</Text>
        <Text style={styles.body}>
          When your circle is ready or moderation changes, this inbox will
          explain what happened clearly.
        </Text>
      </View>
    );
  }

  return (
    <ScreenShell
      eyebrow="Notifications"
      title="Stay in the loop"
      description="Publish, moderation, and system updates land here. Humane status copy matters more than raw backend state."
    >
      {!notificationsEnabled ? (
        <View style={styles.card}>
          <Text style={styles.title}>Notifications are paused</Text>
          <Text style={styles.body}>
            Circle is running with inbox notifications turned off right now.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.card}>
            <Text style={styles.label}>Push updates</Text>
            <Text style={styles.title}>
              {registerPushToken.data?.status === 'registered'
                ? 'Push updates are on'
                : pushDisabled
                  ? 'Push updates are off'
                  : 'Turn on device alerts'}
            </Text>
            <Text style={styles.body}>
              {registerPushToken.data?.message ??
                (pushDisabled
                  ? getPushNotificationsDisabledMessage()
                  : 'Ask only when there is value. This button registers the current device for upload updates after you choose to allow notifications.')}
            </Text>
            {registerPushToken.data?.status === 'registered' ? (
              <Text style={styles.meta}>
                Registered for this anonymous session.
              </Text>
            ) : pushDisabled ? (
              <Text style={styles.meta}>
                Re-enable push only after moving off a personal Apple team.
              </Text>
            ) : (
              <Pressable
                disabled={registerPushToken.isPending}
                onPress={() => void registerPushToken.mutateAsync()}
                style={styles.ctaButton}
              >
                <Text style={styles.ctaText}>
                  {registerPushToken.isPending
                    ? 'Enabling push…'
                    : 'Enable push updates'}
                </Text>
              </Pressable>
            )}
          </View>
          {renderInboxContent()}
        </>
      )}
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
  cardRead: {
    opacity: 0.78,
  },
  cardUnread: {
    borderWidth: 1,
    borderColor: colors.textPrimary,
  },
  ctaButton: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: colors.textPrimary,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  ctaText: {
    color: colors.background,
    fontSize: 14,
    fontWeight: '600',
  },
  summaryCard: {
    borderRadius: 16,
    backgroundColor: colors.surface1,
    padding: 20,
    gap: 6,
  },
  label: {
    color: colors.textSecondary,
    fontSize: 12,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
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
    color: colors.textSecondary,
    fontSize: 13,
  },
  summaryValue: {
    color: colors.textPrimary,
    fontSize: 28,
    fontWeight: '700',
  },
});

function getNotificationTypeLabel(type: string) {
  switch (type) {
    case 'upload_update':
      return 'Upload update';
    case 'video_live':
      return 'Video live';
    case 'moderation_action':
      return 'Moderation update';
    case 'product_broadcast':
      return 'Circle update';
    default:
      return 'Update';
  }
}
