import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { createErrorEnvelope, getRequestId } from './error-envelope.js';
import type { AppServices } from '../services/app-services.js';

const bearerPrefix = 'Bearer ';
const adminSecretHeader = 'x-circle-admin-secret';
const adminActorHeader = 'x-circle-admin-actor';
const unsafeAdminSecrets = new Set([
  '',
  'change-me',
  'circle-admin-stub-secret',
]);

export function getBearerToken(request: FastifyRequest): string | null {
  const authorization = request.headers.authorization;

  if (!authorization?.startsWith(bearerPrefix)) {
    return null;
  }

  return authorization.slice(bearerPrefix.length).trim() || null;
}

export async function requireSession(
  services: AppServices,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const token = getBearerToken(request);

  if (!token) {
    reply
      .status(401)
      .send(
        createErrorEnvelope(
          'SESSION_REQUIRED',
          'Session token is required.',
          undefined,
          { requestId: getRequestId(request) },
        ),
      );
    return null;
  }

  const session = await services.sessions.findByToken(token);

  if (!session) {
    reply
      .status(401)
      .send(
        createErrorEnvelope(
          'SESSION_INVALID',
          'Session token is invalid or expired.',
          undefined,
          { requestId: getRequestId(request) },
        ),
      );
    return null;
  }

  if (session.bannedAt) {
    reply
      .status(403)
      .send(
        createErrorEnvelope(
          'SESSION_BANNED',
          'This session has been banned.',
          undefined,
          { requestId: getRequestId(request) },
        ),
      );
    return null;
  }

  return session;
}

export async function resolveOptionalSession(
  services: AppServices,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const token = getBearerToken(request);

  if (!token) {
    return { ok: true as const, session: null };
  }

  const session = await services.sessions.findByToken(token);

  if (!session) {
    reply
      .status(401)
      .send(
        createErrorEnvelope(
          'SESSION_INVALID',
          'Session token is invalid or expired.',
          undefined,
          { requestId: getRequestId(request) },
        ),
      );
    return { ok: false as const, session: null };
  }

  if (session.bannedAt) {
    reply
      .status(403)
      .send(
        createErrorEnvelope(
          'SESSION_BANNED',
          'This session has been banned.',
          undefined,
          { requestId: getRequestId(request) },
        ),
      );
    return { ok: false as const, session: null };
  }

  return { ok: true as const, session };
}

export function requireAdmin(
  _services: AppServices,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const secret = request.headers[adminSecretHeader];
  const configuredSecret = request.server.env.ADMIN_SESSION_SECRET;

  if (
    typeof secret !== 'string' ||
    secret.length === 0 ||
    !isSafeAdminSessionSecret(configuredSecret) ||
    !timingSafeSecretEqual(secret, configuredSecret)
  ) {
    reply
      .status(401)
      .send(
        createErrorEnvelope(
          'ADMIN_AUTH_REQUIRED',
          'Admin credentials are required for this route.',
          undefined,
          { requestId: getRequestId(request) },
        ),
      );
    return null;
  }

  const actorHeader = request.headers[adminActorHeader];
  const actorId =
    typeof actorHeader === 'string' && actorHeader.trim().length > 0
      ? actorHeader.trim()
      : 'admin@circle.local';

  return {
    actorId,
  };
}

export function isSafeAdminSessionSecret(secret: string | null | undefined) {
  const normalizedSecret = secret?.trim() ?? '';

  return (
    normalizedSecret.length >= 32 && !unsafeAdminSecrets.has(normalizedSecret)
  );
}

function timingSafeSecretEqual(input: string, secret: string) {
  const inputDigest = createHash('sha256').update(input).digest();
  const secretDigest = createHash('sha256').update(secret).digest();

  return timingSafeEqual(inputDigest, secretDigest);
}
