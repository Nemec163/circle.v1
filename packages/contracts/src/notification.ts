import { z } from 'zod';

export const NotificationTypeSchema = z.enum([
  'asset_ready',
  'moderation_update',
  'system',
]);

export const NotificationSchema = z.object({
  id: z.uuid(),
  type: NotificationTypeSchema,
  title: z.string().trim().min(1),
  body: z.string().trim().min(1),
  createdAt: z.iso.datetime(),
  readAt: z.iso.datetime().nullable(),
});

export const NotificationListSchema = z.object({
  items: z.array(NotificationSchema),
  unreadCount: z.int().nonnegative(),
});

export type Notification = z.infer<typeof NotificationSchema>;
export type NotificationList = z.infer<typeof NotificationListSchema>;
export type NotificationType = z.infer<typeof NotificationTypeSchema>;
