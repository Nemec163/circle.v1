import type { FastifyReply, FastifyRequest } from 'fastify';

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    requestId?: string | null;
    retryable: boolean;
    details?: Record<string, unknown>;
  };
}

export function createErrorEnvelope(
  code: string,
  message: string,
  details?: Record<string, unknown>,
  options: { requestId?: string | null; retryable?: boolean } = {},
): ErrorEnvelope {
  return {
    error: {
      code,
      message,
      requestId: options.requestId ?? null,
      retryable: options.retryable ?? false,
      ...(details ? { details } : {}),
    },
  };
}

export function sendNotImplemented(
  reply: FastifyReply,
  code: string,
  route: string,
) {
  return reply.status(501).send(
    createErrorEnvelope(code, 'Route is scaffolded but not implemented yet.', {
      route,
    }),
  );
}

export function getRequestId(request: FastifyRequest): string | null {
  return request.id ?? null;
}
