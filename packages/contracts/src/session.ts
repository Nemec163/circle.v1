import { z } from 'zod';

export const SessionSchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
});

export const AnonymousSessionResponseSchema = z.object({
  token: z.string().min(32),
  session: SessionSchema,
});

export type Session = z.infer<typeof SessionSchema>;
export type AnonymousSessionResponse = z.infer<
  typeof AnonymousSessionResponseSchema
>;
