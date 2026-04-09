import type { NotificationType } from '@circle/contracts';

import type { PushTarget } from './push-token-service.js';

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';

export type PushNotificationDelivery = {
  body: string;
  deepLink: string | null;
  notificationId: string;
  targets: PushTarget[];
  title: string;
  type: NotificationType;
};

export interface PushDispatcher {
  sendNotification(input: PushNotificationDelivery): Promise<void>;
}

type ExpoPushMessage = {
  body: string;
  data: {
    deepLink: string | null;
    notificationId: string;
    type: NotificationType;
  };
  title: string;
  to: string;
};

export function createNoopPushDispatcher(): PushDispatcher {
  return {
    async sendNotification() {},
  };
}

export function createExpoPushDispatcher(
  fetchImpl: typeof fetch = fetch,
): PushDispatcher {
  return {
    async sendNotification(input) {
      if (input.targets.length === 0) {
        return;
      }

      const messages: ExpoPushMessage[] = input.targets.map((target) => ({
        to: target.expoPushToken,
        title: input.title,
        body: input.body,
        data: {
          deepLink: input.deepLink,
          notificationId: input.notificationId,
          type: input.type,
        },
      }));

      const response = await fetchImpl(EXPO_PUSH_ENDPOINT, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messages),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(
          `Expo push send failed with status ${response.status}${
            body ? `: ${body}` : ''
          }`,
        );
      }
    },
  };
}
