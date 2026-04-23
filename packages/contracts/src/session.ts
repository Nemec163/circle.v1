import { z } from 'zod';

export const SessionAuthProviderSchema = z.enum([
  'apple',
  'google',
  'password',
]);

export const SessionUserSchema = z.object({
  id: z.uuid(),
  displayName: z.string().trim().min(1).max(80),
  avatarUrl: z.url().nullable(),
  authProviders: z.array(SessionAuthProviderSchema).min(1),
});

export const SessionSchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
  user: SessionUserSchema.nullable(),
});

export const SessionTokenResponseSchema = z.object({
  token: z.string().min(32),
  session: SessionSchema,
});

export const AnonymousSessionResponseSchema = SessionTokenResponseSchema;

export const ClaimSessionProfileSchema = z.object({
  avatarUrl: z.url().nullable().optional(),
  displayName: z.string().trim().min(1).max(80).nullable().optional(),
  email: z.email().nullable().optional(),
});

export const ClaimGoogleSessionRequestSchema = z.object({
  provider: z.literal('google'),
  idToken: z.string().trim().min(1),
  profile: ClaimSessionProfileSchema.optional(),
});

export const ClaimAppleSessionRequestSchema = z.object({
  provider: z.literal('apple'),
  authorizationCode: z.string().trim().min(1),
  idToken: z.string().trim().min(1),
  nonce: z.string().trim().min(1),
  profile: ClaimSessionProfileSchema.optional(),
});

export const ClaimSessionRequestSchema = z.discriminatedUnion('provider', [
  ClaimAppleSessionRequestSchema,
  ClaimGoogleSessionRequestSchema,
]);

export const RegisterEmailSessionRequestSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  email: z.email(),
  password: z.string().min(12).max(200),
});

export const LoginEmailSessionRequestSchema = z.object({
  email: z.email(),
  password: z.string().min(1).max(200),
});

export type Session = z.infer<typeof SessionSchema>;
export type SessionAuthProvider = z.infer<typeof SessionAuthProviderSchema>;
export type SessionUser = z.infer<typeof SessionUserSchema>;
export type SessionTokenResponse = z.infer<typeof SessionTokenResponseSchema>;
export type AnonymousSessionResponse = z.infer<
  typeof AnonymousSessionResponseSchema
>;
export type ClaimSessionProfile = z.infer<typeof ClaimSessionProfileSchema>;
export type ClaimSessionRequest = z.infer<typeof ClaimSessionRequestSchema>;
export type RegisterEmailSessionRequest = z.infer<
  typeof RegisterEmailSessionRequestSchema
>;
export type LoginEmailSessionRequest = z.infer<
  typeof LoginEmailSessionRequestSchema
>;
