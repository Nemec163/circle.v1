import { z } from 'zod';

export const PushPlatformSchema = z.enum(['ios', 'android']);

export const PushTokenRegistrationRequestSchema = z.object({
  expoPushToken: z.string().trim().min(1),
  platform: PushPlatformSchema,
});

export const PushTokenRegistrationResponseSchema = z.object({
  registered: z.literal(true),
});

export type PushPlatform = z.infer<typeof PushPlatformSchema>;
export type PushTokenRegistrationRequest = z.infer<
  typeof PushTokenRegistrationRequestSchema
>;
export type PushTokenRegistrationResponse = z.infer<
  typeof PushTokenRegistrationResponseSchema
>;
