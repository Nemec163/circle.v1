import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTPayload,
  errors as joseErrors,
} from 'jose';

import type { ApiEnv } from '@circle/config';
import type {
  ClaimSessionRequest,
  SessionAuthProvider,
} from '@circle/contracts';

const appleJwks = createRemoteJWKSet(
  new URL('https://appleid.apple.com/auth/keys'),
);
const googleJwks = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);

type IdentityVerifierOptions = {
  now?: () => Date;
};

export type VerifiedIdentity = {
  avatarUrl: string | null;
  displayName: string | null;
  email: string | null;
  emailVerifiedAt: string | null;
  provider: SessionAuthProvider;
  subject: string;
};

export interface IdentityVerifier {
  verify(request: ClaimSessionRequest): Promise<VerifiedIdentity>;
}

export class IdentityVerifierError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly statusCode: number;

  constructor(
    code: string,
    message: string,
    statusCode: number,
    retryable = false,
  ) {
    super(message);
    this.name = 'IdentityVerifierError';
    this.code = code;
    this.retryable = retryable;
    this.statusCode = statusCode;
  }
}

export function createIdentityVerifier(
  env: ApiEnv,
  options: IdentityVerifierOptions = {},
): IdentityVerifier {
  const now = options.now ?? (() => new Date());

  if (env.NODE_ENV === 'test') {
    return createStubIdentityVerifier(now);
  }

  return {
    async verify(request) {
      switch (request.provider) {
        case 'apple':
          return verifyAppleIdentity(env, request, now);
        case 'google':
          return verifyGoogleIdentity(env, request, now);
      }
    },
  };
}

function createStubIdentityVerifier(now: () => Date): IdentityVerifier {
  return {
    async verify(request) {
      const prefix =
        request.provider === 'apple' ? 'test-apple:' : 'test-google:';

      if (!request.idToken.startsWith(prefix)) {
        throw new IdentityVerifierError(
          'AUTH_IDENTITY_INVALID',
          'Could not verify the provider identity token.',
          401,
        );
      }

      const subject = request.idToken.slice(prefix.length).trim();

      if (!subject) {
        throw new IdentityVerifierError(
          'AUTH_IDENTITY_INVALID',
          'Could not verify the provider identity token.',
          401,
        );
      }

      return {
        avatarUrl: request.profile?.avatarUrl ?? null,
        displayName:
          request.profile?.displayName ?? `${request.provider}-${subject}`,
        email: request.profile?.email ?? `${subject}@circle.test`,
        emailVerifiedAt: now().toISOString(),
        provider: request.provider,
        subject,
      };
    },
  };
}

async function verifyGoogleIdentity(
  env: ApiEnv,
  request: Extract<ClaimSessionRequest, { provider: 'google' }>,
  now: () => Date,
): Promise<VerifiedIdentity> {
  const audiences = parseAudienceList(env.GOOGLE_AUTH_CLIENT_IDS, 'google');

  try {
    const verification = await jwtVerify(request.idToken, googleJwks, {
      audience: audiences,
      issuer: ['accounts.google.com', 'https://accounts.google.com'],
    });
    const payload = verification.payload as JWTPayload & {
      email?: unknown;
      email_verified?: unknown;
      name?: unknown;
      picture?: unknown;
      sub?: unknown;
    };
    const subject = readSubject(payload);

    return {
      avatarUrl:
        normalizeUrl(request.profile?.avatarUrl) ??
        normalizeUrl(payload.picture) ??
        null,
      displayName:
        normalizeText(request.profile?.displayName) ??
        normalizeText(payload.name) ??
        null,
      email:
        normalizeEmail(payload.email) ?? normalizeEmail(request.profile?.email),
      emailVerifiedAt: normalizeGoogleEmailVerified(payload.email_verified)
        ? now().toISOString()
        : null,
      provider: 'google',
      subject,
    };
  } catch (error) {
    throw mapIdentityVerificationError(error);
  }
}

async function verifyAppleIdentity(
  env: ApiEnv,
  request: Extract<ClaimSessionRequest, { provider: 'apple' }>,
  now: () => Date,
): Promise<VerifiedIdentity> {
  const audiences = parseAudienceList(env.APPLE_AUTH_AUDIENCES, 'apple');

  try {
    const verification = await jwtVerify(request.idToken, appleJwks, {
      audience: audiences,
      issuer: 'https://appleid.apple.com',
    });
    const payload = verification.payload as JWTPayload & {
      email?: unknown;
      email_verified?: unknown;
      nonce?: unknown;
      sub?: unknown;
    };
    const subject = readSubject(payload);
    const nonce = normalizeText(payload.nonce);

    if (!nonce || nonce !== request.nonce) {
      throw new IdentityVerifierError(
        'AUTH_NONCE_INVALID',
        'Apple sign-in could not be validated for this session.',
        401,
      );
    }

    return {
      avatarUrl: normalizeUrl(request.profile?.avatarUrl),
      displayName: normalizeText(request.profile?.displayName),
      email:
        normalizeEmail(payload.email) ?? normalizeEmail(request.profile?.email),
      emailVerifiedAt: normalizeAppleEmailVerified(payload.email_verified)
        ? now().toISOString()
        : null,
      provider: 'apple',
      subject,
    };
  } catch (error) {
    if (error instanceof IdentityVerifierError) {
      throw error;
    }

    throw mapIdentityVerificationError(error);
  }
}

function mapIdentityVerificationError(error: unknown) {
  if (error instanceof joseErrors.JOSEError) {
    return new IdentityVerifierError(
      'AUTH_IDENTITY_INVALID',
      'Could not verify the provider identity token.',
      401,
    );
  }

  return new IdentityVerifierError(
    'AUTH_IDENTITY_UNAVAILABLE',
    error instanceof Error ? error.message : 'Identity verification failed.',
    502,
    true,
  );
}

function normalizeAppleEmailVerified(value: unknown) {
  return value === true || value === 'true';
}

function normalizeEmail(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

function normalizeGoogleEmailVerified(value: unknown) {
  return value === true;
}

function normalizeText(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function normalizeUrl(value: unknown) {
  const normalized = normalizeText(value);

  if (!normalized) {
    return null;
  }

  try {
    return new URL(normalized).toString();
  } catch {
    return null;
  }
}

function parseAudienceList(value: string, provider: SessionAuthProvider) {
  const audiences = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (audiences.length === 0) {
    throw new IdentityVerifierError(
      'AUTH_PROVIDER_NOT_CONFIGURED',
      `${capitalize(provider)} sign-in is not configured on the server yet.`,
      503,
      true,
    );
  }

  return audiences;
}

function readSubject(payload: JWTPayload & { sub?: unknown }) {
  const subject = normalizeText(payload.sub);

  if (!subject) {
    throw new IdentityVerifierError(
      'AUTH_IDENTITY_INVALID',
      'Could not verify the provider identity token.',
      401,
    );
  }

  return subject;
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
