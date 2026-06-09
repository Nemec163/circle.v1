import type { FastifyInstance } from 'fastify';

import {
  ClaimSessionRequestSchema,
  LoginEmailSessionRequestSchema,
  RegisterEmailSessionRequestSchema,
} from '@circle/contracts';

import { requireSession, resolveOptionalSession } from '../lib/auth.js';
import { createErrorEnvelope, getRequestId } from '../lib/error-envelope.js';
import { IdentityVerifierError } from '../services/identity-verifier.js';
import { SessionStoreError } from '../services/session-store.js';

export async function registerSessionRoutes(app: FastifyInstance) {
  app.post('/', async (_request, reply) => {
    const response = await app.services.sessions.createSession();

    return reply.status(201).send(response);
  });

  app.delete('/', async (request, reply) => {
    const session = await requireSession(app.services, request, reply);

    if (!session) {
      return reply;
    }

    await app.services.sessions.revokeSession(session.id);
    return reply.status(204).send();
  });

  app.post('/email/register', async (request, reply) => {
    const sessionResult = await resolveOptionalSession(
      app.services,
      request,
      reply,
    );

    if (!sessionResult.ok) {
      return reply;
    }

    const parsedBody = RegisterEmailSessionRequestSchema.safeParse(
      request.body ?? {},
    );

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'AUTH_EMAIL_REGISTER_INVALID',
          'Email sign-up payload is invalid.',
          {
            issues: parsedBody.error.issues,
          },
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    try {
      const response = await app.services.sessions.registerEmailSession({
        currentSession: sessionResult.session,
        ...parsedBody.data,
      });

      return reply.status(201).send(response);
    } catch (error) {
      if (error instanceof SessionStoreError) {
        return sendSessionStoreErrorReply(reply, request, error);
      }

      throw error;
    }
  });

  app.post('/email/login', async (request, reply) => {
    const sessionResult = await resolveOptionalSession(
      app.services,
      request,
      reply,
    );

    if (!sessionResult.ok) {
      return reply;
    }

    const parsedBody = LoginEmailSessionRequestSchema.safeParse(
      request.body ?? {},
    );

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'AUTH_EMAIL_LOGIN_INVALID',
          'Email sign-in payload is invalid.',
          {
            issues: parsedBody.error.issues,
          },
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    try {
      const response = await app.services.sessions.loginEmailSession({
        currentSession: sessionResult.session,
        ...parsedBody.data,
      });

      return reply.status(200).send(response);
    } catch (error) {
      if (error instanceof SessionStoreError) {
        return sendSessionStoreErrorReply(reply, request, error);
      }

      throw error;
    }
  });

  app.post('/claim', async (request, reply) => {
    const sessionResult = await resolveOptionalSession(
      app.services,
      request,
      reply,
    );

    if (!sessionResult.ok) {
      return reply;
    }

    const parsedBody = ClaimSessionRequestSchema.safeParse(request.body ?? {});

    if (!parsedBody.success) {
      return reply.status(400).send(
        createErrorEnvelope(
          'SESSION_CLAIM_INVALID',
          'Session claim payload is invalid.',
          {
            issues: parsedBody.error.issues,
          },
          {
            requestId: getRequestId(request),
          },
        ),
      );
    }

    try {
      const identity = await app.services.identityVerifier.verify(
        parsedBody.data,
      );
      const response = await app.services.sessions.claimSession({
        currentSession: sessionResult.session,
        identity,
        profile: parsedBody.data.profile,
      });

      return reply.status(200).send(response);
    } catch (error) {
      if (
        error instanceof IdentityVerifierError ||
        error instanceof SessionStoreError
      ) {
        return sendSessionStoreErrorReply(reply, request, error);
      }

      throw error;
    }
  });
}

function sendSessionStoreErrorReply(
  reply: {
    status: (statusCode: number) => {
      send: (payload: unknown) => unknown;
    };
  },
  request: { id: string },
  error: IdentityVerifierError | SessionStoreError,
) {
  return reply.status(error.statusCode).send(
    createErrorEnvelope(error.code, error.message, undefined, {
      requestId: request.id,
      retryable: error.retryable,
    }),
  );
}
