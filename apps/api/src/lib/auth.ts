import type { FastifyReply, FastifyRequest } from 'fastify';

import { createErrorEnvelope, getRequestId } from './error-envelope.js';
import type { AppServices } from '../services/app-services.js';

const bearerPrefix = 'Bearer ';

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
          'Anonymous session token is required.',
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
          'Anonymous session token is invalid or expired.',
          undefined,
          { requestId: getRequestId(request) },
        ),
      );
    return null;
  }

  return session;
}
